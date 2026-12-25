export type CompiledFormula = (t: number, n: number, fs: number) => number;

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; name: string }
  | { type: 'op'; op: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'eof' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      const slice = expr.slice(i);
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(slice);
      if (!m) throw new Error(`Invalid number near "${slice.slice(0, 8)}"`);
      tokens.push({ type: 'num', value: Number(m[0]) });
      i += m[0].length;
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const slice = expr.slice(i);
      const m = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(slice)!;
      tokens.push({ type: 'ident', name: m[0].toLowerCase() });
      i += m[0].length;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', op: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected character "${ch}" at position ${i + 1}`);
  }

  tokens.push({ type: 'eof' });
  return tokens;
}

const FUNCTIONS: Record<string, (args: number[]) => number> = {
  sin: (a) => Math.sin(a[0] ?? 0),
  cos: (a) => Math.cos(a[0] ?? 0),
  tan: (a) => Math.tan(a[0] ?? 0),
  exp: (a) => Math.exp(Math.max(-60, Math.min(60, a[0] ?? 0))),
  log: (a) => Math.log(Math.max(1e-12, Math.abs(a[0] ?? 1))),
  log10: (a) => Math.log10(Math.max(1e-12, Math.abs(a[0] ?? 1))),
  abs: (a) => Math.abs(a[0] ?? 0),
  sqrt: (a) => Math.sqrt(Math.max(0, a[0] ?? 0)),
  sign: (a) => Math.sign(a[0] ?? 0),
  min: (a) => Math.min(...a),
  max: (a) => Math.max(...a),
  clamp: (a) => Math.max(a[1] ?? -1, Math.min(a[2] ?? 1, a[0] ?? 0)),
  step: (a) => ((a[0] ?? 0) >= 0 ? 1 : 0),
  sinc: (a) => {
    const x = Math.PI * (a[0] ?? 0);
    return Math.abs(x) < 1e-12 ? 1 : Math.sin(x) / x;
  },
  square: (a) => {
    const phase = (((a[0] ?? 0) / (2 * Math.PI)) % 1 + 1) % 1;
    const duty = Math.max(0.02, Math.min(0.98, a[1] ?? 0.5));
    return phase < duty ? 1 : -1;
  },
  tri: (a) => {
    const p = (((a[0] ?? 0) / (2 * Math.PI)) % 1 + 1) % 1;
    return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
  },
  saw: (a) => {
    const p = (((a[0] ?? 0) / (2 * Math.PI)) % 1 + 1) % 1;
    return 2 * p - 1;
  },
  pulse: (a) => {
    // pulse(phaseRad, duty) -> 1 during duty, 0 otherwise
    const p = (((a[0] ?? 0) / (2 * Math.PI)) % 1 + 1) % 1;
    const duty = Math.max(0.01, Math.min(0.99, a[1] ?? 0.2));
    return p < duty ? 1 : 0;
  },
};

/**
 * Safe recursive-descent math expression compiler (zero eval / Function constructor).
 * Supported variables: t (seconds), n (sample index), fs (sample rate), pi, e.
 */
export function compileFormula(expr: string): CompiledFormula {
  const trimmed = expr.trim();
  if (!trimmed) {
    throw new Error('Formula cannot be empty.');
  }

  const tokens = tokenize(trimmed);
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpression = (): CompiledFormula => {
    let left = parseTerm();
    while (peek().type === 'op' && ((peek() as { op: string }).op === '+' || (peek() as { op: string }).op === '-')) {
      const op = (consume() as { op: string }).op;
      const right = parseTerm();
      const prevLeft = left;
      left =
        op === '+'
          ? (t, n, fs) => prevLeft(t, n, fs) + right(t, n, fs)
          : (t, n, fs) => prevLeft(t, n, fs) - right(t, n, fs);
    }
    return left;
  };

  const parseTerm = (): CompiledFormula => {
    let left = parsePower();
    while (
      peek().type === 'op' &&
      ['*', '/', '%'].includes((peek() as { op: string }).op)
    ) {
      const op = (consume() as { op: string }).op;
      const right = parsePower();
      const prevLeft = left;
      if (op === '*') {
        left = (t, n, fs) => prevLeft(t, n, fs) * right(t, n, fs);
      } else if (op === '/') {
        left = (t, n, fs) => {
          const d = right(t, n, fs);
          return Math.abs(d) < 1e-18 ? 0 : prevLeft(t, n, fs) / d;
        };
      } else {
        left = (t, n, fs) => {
          const d = right(t, n, fs);
          return Math.abs(d) < 1e-18 ? 0 : prevLeft(t, n, fs) % d;
        };
      }
    }
    return left;
  };

  const parsePower = (): CompiledFormula => {
    let base = parseUnary();
    if (peek().type === 'op' && (peek() as { op: string }).op === '^') {
      consume();
      const exp = parsePower();
      const prevBase = base;
      base = (t, n, fs) => Math.pow(prevBase(t, n, fs), exp(t, n, fs));
    }
    return base;
  };

  const parseUnary = (): CompiledFormula => {
    if (peek().type === 'op' && (peek() as { op: string }).op === '+') {
      consume();
      return parseUnary();
    }
    if (peek().type === 'op' && (peek() as { op: string }).op === '-') {
      consume();
      const inner = parseUnary();
      return (t, n, fs) => -inner(t, n, fs);
    }
    return parsePrimary();
  };

  const parsePrimary = (): CompiledFormula => {
    const tok = peek();
    if (tok.type === 'num') {
      consume();
      const val = tok.value;
      return () => val;
    }

    if (tok.type === 'lparen') {
      consume();
      const inner = parseExpression();
      if (peek().type !== 'rparen') {
        throw new Error('Missing closing parenthesis ")"');
      }
      consume();
      return inner;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.name;

      // Function call
      if (peek().type === 'lparen') {
        const fn = FUNCTIONS[name];
        if (!fn) {
          throw new Error(`Unknown function "${name}()"`);
        }
        consume(); // '('
        const argNodes: CompiledFormula[] = [];
        if (peek().type !== 'rparen') {
          argNodes.push(parseExpression());
          while (peek().type === 'comma') {
            consume();
            argNodes.push(parseExpression());
          }
        }
        if (peek().type !== 'rparen') {
          throw new Error(`Missing ")" after arguments to "${name}()"`);
        }
        consume();
        return (t, n, fs) => fn(argNodes.map((a) => a(t, n, fs)));
      }

      // Variable / constant
      if (name === 't') return (t) => t;
      if (name === 'n') return (_t, n) => n;
      if (name === 'fs') return (_t, _n, fs) => fs;
      if (name === 'pi') return () => Math.PI;
      if (name === 'e') return () => Math.E;

      throw new Error(`Unknown variable "${name}". Allowed: t, n, fs, pi, e.`);
    }

    throw new Error('Unexpected end of expression.');
  };

  const ast = parseExpression();
  if (peek().type !== 'eof') {
    throw new Error('Unexpected trailing token in formula.');
  }

  return (t, n, fs) => {
    const v = ast(t, n, fs);
    return Number.isFinite(v) ? v : 0;
  };
}
