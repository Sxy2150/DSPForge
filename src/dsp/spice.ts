export type SpiceElementKind = 'R' | 'C' | 'L' | 'V' | 'E';

export interface SpiceElement {
  kind: SpiceElementKind;
  name: string;
  n1: string;
  n2: string;
  ctrl1?: string;
  ctrl2?: string;
  value: number;
}

export interface ParsedSpiceCircuit {
  title: string;
  elements: SpiceElement[];
  nodes: string[]; // Non-ground node names
  defaultInputNode: string;
  defaultOutputNode: string;
  counts: { r: number; c: number; l: number; e: number; v: number };
}

export interface SpiceTemplate {
  id: string;
  labelEn: string;
  labelZh: string;
  recommendedFs: number;
  netlist: string;
}

export const SPICE_TEMPLATES: SpiceTemplate[] = [
  {
    id: 'lc-pi-2mhz',
    labelEn: '3rd-Order RF LC Pi Lowpass (2 MHz, 50 Ω)',
    labelZh: '3 阶射频 LC π 型低通 (2 MHz, 50 Ω)',
    recommendedFs: 20_000_000,
    netlist: `* 3rd-Order Butterworth LC Pi Lowpass (fc = 2 MHz, Z0 = 50 Ohm)
Vin in 0 AC 1
Rs in n1 50
C1 n1 0 1.59n
L1 n1 out 7.96u
C2 out 0 1.59n
Rl out 0 50
.end`,
  },
  {
    id: 'twin-t-50hz',
    labelEn: 'Twin-T 50 Hz Mains Notch Filter',
    labelZh: '双 T 型 50 Hz 工频陷波网络',
    recommendedFs: 2_000,
    netlist: `* Passive Twin-T Notch Filter (f0 = 50 Hz)
Vin in 0 AC 1
R1 in n1 31.83k
R2 n1 out 31.83k
C3 n1 0 200n
C1 in n2 100n
C2 n2 out 100n
R3 n2 0 15.92k
Rload out 0 10meg
.end`,
  },
  {
    id: 'opamp-sallen-key',
    labelEn: 'Active Op-Amp Sallen-Key Lowpass (1 kHz)',
    labelZh: '运放有源 Sallen-Key 低通 (1 kHz)',
    recommendedFs: 10_000,
    netlist: `* Unity-Gain Op-Amp Sallen-Key Butterworth LP (fc = 1 kHz)
Vin in 0 AC 1
R1 in na 1.59k
R2 na nb 1.59k
C1 na out 141.4n
C2 nb 0 70.7n
Eopamp out 0 nb out 1e5
.end`,
  },
];

const DB_FLOOR = -120;
const GMIN = 1e-12;
const L_SERIES_R = 1e-9;

export function parseSpiceValue(raw: string): number {
  const cleaned = raw.trim().toLowerCase().replace(/ω|ohm|ohms|hz|f$|h$/g, '');
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|mil|[fpnumkgt])?/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid SPICE numeric value: "${raw}"`);
  }
  const num = Number(match[1]);
  if (!Number.isFinite(num)) {
    throw new Error(`Non-finite SPICE value: "${raw}"`);
  }
  const suffix = match[2] ?? '';
  const multipliers: Record<string, number> = {
    '': 1,
    f: 1e-15,
    p: 1e-12,
    n: 1e-9,
    u: 1e-6,
    m: 1e-3,
    k: 1e3,
    meg: 1e6,
    g: 1e9,
    t: 1e12,
    mil: 25.4e-6,
  };
  return num * (multipliers[suffix] ?? 1);
}

function normalizeNode(node: string): string {
  const lower = node.trim().toLowerCase();
  if (lower === '0' || lower === 'gnd' || lower === 'ground') return '0';
  return lower;
}

export function parseSpiceNetlist(netlist: string): ParsedSpiceCircuit {
  const lines = netlist.split(/\r?\n/);
  let title = 'Custom SPICE Circuit';
  const elements: SpiceElement[] = [];
  const nodeSet = new Set<string>();
  const counts = { r: 0, c: 0, l: 0, e: 0, v: 0 };

  let probeOutput: string | null = null;
  let firstLineSeen = false;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx].trim();
    if (!rawLine) continue;

    if (!firstLineSeen && rawLine.startsWith('*')) {
      title = rawLine.replace(/^\*+\s*/, '').trim() || title;
      firstLineSeen = true;
      continue;
    }
    firstLineSeen = true;

    // Strip inline comments starting with ; or *
    const commentStripped = rawLine.split(';')[0].trim();
    if (!commentStripped || commentStripped.startsWith('*')) continue;

    if (commentStripped.startsWith('.')) {
      const lower = commentStripped.toLowerCase();
      if (lower.startsWith('.end')) break;
      const probeMatch = /\.probe\s+v\(([^)]+)\)/i.exec(commentStripped);
      if (probeMatch) {
        probeOutput = normalizeNode(probeMatch[1]);
      }
      continue;
    }

    const tokens = commentStripped.split(/\s+/);
    const name = tokens[0];
    const prefix = name[0].toUpperCase();

    if (prefix === 'R' || prefix === 'C' || prefix === 'L') {
      if (tokens.length < 4) {
        throw new Error(`Line ${lineIdx + 1}: ${name} requires "<name> <n+> <n-> <value>"`);
      }
      const n1 = normalizeNode(tokens[1]);
      const n2 = normalizeNode(tokens[2]);
      const value = parseSpiceValue(tokens[3]);
      if (value <= 0) {
        throw new Error(`Line ${lineIdx + 1}: ${name} value must be positive.`);
      }
      elements.push({ kind: prefix, name, n1, n2, value });
      if (n1 !== '0') nodeSet.add(n1);
      if (n2 !== '0') nodeSet.add(n2);
      if (prefix === 'R') counts.r++;
      else if (prefix === 'C') counts.c++;
      else counts.l++;
    } else if (prefix === 'V') {
      if (tokens.length < 3) {
        throw new Error(`Line ${lineIdx + 1}: ${name} requires "<name> <n+> <n->"`);
      }
      const n1 = normalizeNode(tokens[1]);
      const n2 = normalizeNode(tokens[2]);
      let dc = 0;
      let index = 3;
      if (tokens[index]?.toLowerCase() === 'dc') {
        if (index + 1 >= tokens.length) throw new Error(`Line ${lineIdx + 1}: Missing DC voltage.`);
        dc = parseSpiceValue(tokens[index + 1]);
        index += 2;
      } else if (tokens[index] && /^[+-.\d]/.test(tokens[index])) {
        dc = parseSpiceValue(tokens[index++]);
      }
      if (tokens[index]?.toLowerCase() === 'ac') {
        // AC is a normalized, single-input transfer sweep. Syntax is validated here.
        if (tokens[index + 1]) parseSpiceValue(tokens[index + 1]);
        if (tokens[index + 2]) parseSpiceValue(tokens[index + 2]);
        index = Math.min(index + 3, tokens.length);
      }
      if (index !== tokens.length) {
        throw new Error(`Line ${lineIdx + 1}: ${name} supports DC and AC voltage specifications.`);
      }
      elements.push({ kind: 'V', name, n1, n2, value: dc });
      if (n1 !== '0') nodeSet.add(n1);
      if (n2 !== '0') nodeSet.add(n2);
      counts.v++;
    } else if (prefix === 'E') {
      if (tokens.length < 6) {
        throw new Error(
          `Line ${lineIdx + 1}: ${name} requires "<name> <out+> <out-> <ctrl+> <ctrl-> <gain>"`,
        );
      }
      const n1 = normalizeNode(tokens[1]);
      const n2 = normalizeNode(tokens[2]);
      const ctrl1 = normalizeNode(tokens[3]);
      const ctrl2 = normalizeNode(tokens[4]);
      const value = parseSpiceValue(tokens[5]);
      elements.push({ kind: 'E', name, n1, n2, ctrl1, ctrl2, value });
      for (const nd of [n1, n2, ctrl1, ctrl2]) {
        if (nd !== '0') nodeSet.add(nd);
      }
      counts.e++;
    } else {
      throw new Error(
        `Line ${lineIdx + 1}: Unsupported component "${name}". Supported linear SPICE elements: R, C, L, V, E.`,
      );
    }
  }

  const nodes = Array.from(nodeSet);
  if (nodes.length === 0 || elements.length === 0) {
    throw new Error('SPICE netlist contains no valid components or non-ground nodes.');
  }
  if (nodes.length > 48) {
    throw new Error('Circuit exceeds 48-node real-time browser solver limit.');
  }

  // Prefer the conventional signal input when a bias source appears first.
  const vSource = elements.find((e) => e.kind === 'V');
  const defaultInputNode =
    (nodeSet.has('in') ? 'in' : null) ??
    (vSource && vSource.n1 !== '0' ? vSource.n1 : nodes[0]);

  const defaultOutputNode =
    (probeOutput && nodeSet.has(probeOutput) ? probeOutput : null) ??
    (nodeSet.has('out') ? 'out' : nodes[nodes.length - 1]);

  return {
    title,
    elements,
    nodes,
    defaultInputNode,
    defaultOutputNode,
    counts,
  };
}

interface ComplexSolveResult {
  re: Float64Array;
  im: Float64Array;
}

/**
 * Solves complex linear system A * x = b via Gaussian elimination with partial pivoting.
 */
function solveComplexLinear(
  n: number,
  aRe: Float64Array,
  aIm: Float64Array,
  bRe: Float64Array,
  bIm: Float64Array,
): ComplexSolveResult | null {
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotMag = 0;
    for (let r = col; r < n; r++) {
      const idx = r * n + col;
      const mag = aRe[idx] * aRe[idx] + aIm[idx] * aIm[idx];
      if (mag > pivotMag) {
        pivotMag = mag;
        pivotRow = r;
      }
    }
    if (pivotMag < 1e-30) return null;

    if (pivotRow !== col) {
      for (let k = col; k < n; k++) {
        const i1 = col * n + k;
        const i2 = pivotRow * n + k;
        const tr = aRe[i1]; aRe[i1] = aRe[i2]; aRe[i2] = tr;
        const ti = aIm[i1]; aIm[i1] = aIm[i2]; aIm[i2] = ti;
      }
      const br = bRe[col]; bRe[col] = bRe[pivotRow]; bRe[pivotRow] = br;
      const bi = bIm[col]; bIm[col] = bIm[pivotRow]; bIm[pivotRow] = bi;
    }

    const pIdx = col * n + col;
    const pRe = aRe[pIdx];
    const pIm = aIm[pIdx];
    const pDen = pRe * pRe + pIm * pIm;

    for (let r = col + 1; r < n; r++) {
      const rIdx = r * n + col;
      const numRe = aRe[rIdx];
      const numIm = aIm[rIdx];
      if (numRe === 0 && numIm === 0) continue;

      const fRe = (numRe * pRe + numIm * pIm) / pDen;
      const fIm = (numIm * pRe - numRe * pIm) / pDen;
      aRe[rIdx] = 0;
      aIm[rIdx] = 0;

      for (let k = col + 1; k < n; k++) {
        const rk = r * n + k;
        const ck = col * n + k;
        aRe[rk] -= fRe * aRe[ck] - fIm * aIm[ck];
        aIm[rk] -= fRe * aIm[ck] + fIm * aRe[ck];
      }
      bRe[r] -= fRe * bRe[col] - fIm * bIm[col];
      bIm[r] -= fRe * bIm[col] + fIm * bRe[col];
    }
  }

  const xRe = new Float64Array(n);
  const xIm = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sRe = bRe[r];
    let sIm = bIm[r];
    for (let k = r + 1; k < n; k++) {
      const rk = r * n + k;
      sRe -= aRe[rk] * xRe[k] - aIm[rk] * xIm[k];
      sIm -= aRe[rk] * xIm[k] + aIm[rk] * xRe[k];
    }
    const dIdx = r * n + r;
    const dRe = aRe[dIdx];
    const dIm = aIm[dIdx];
    const dDen = dRe * dRe + dIm * dIm;
    if (dDen < 1e-30) return null;
    xRe[r] = (sRe * dRe + sIm * dIm) / dDen;
    xIm[r] = (sIm * dRe - sRe * dIm) / dDen;
  }

  return { re: xRe, im: xIm };
}

interface LuFactorization {
  n: number;
  lu: Float64Array;
  piv: Int32Array;
}

function luFactorize(n: number, matrix: Float64Array): LuFactorization | null {
  const lu = new Float64Array(matrix);
  const piv = new Int32Array(n);
  for (let i = 0; i < n; i++) piv[i] = i;

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(lu[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(lu[r * n + col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-24) return null;

    if (pivotRow !== col) {
      for (let k = 0; k < n; k++) {
        const i1 = col * n + k;
        const i2 = pivotRow * n + k;
        const tmp = lu[i1];
        lu[i1] = lu[i2];
        lu[i2] = tmp;
      }
      const tp = piv[col];
      piv[col] = piv[pivotRow];
      piv[pivotRow] = tp;
    }

    const pivotVal = lu[col * n + col];
    for (let r = col + 1; r < n; r++) {
      const factor = lu[r * n + col] / pivotVal;
      lu[r * n + col] = factor;
      for (let k = col + 1; k < n; k++) {
        lu[r * n + k] -= factor * lu[col * n + k];
      }
    }
  }

  return { n, lu, piv };
}

function luSolveInto(fact: LuFactorization, rhs: Float64Array, out: Float64Array): void {
  const { n, lu, piv } = fact;
  for (let i = 0; i < n; i++) {
    out[i] = rhs[piv[i]];
  }
  for (let i = 1; i < n; i++) {
    let sum = out[i];
    const rowOff = i * n;
    for (let j = 0; j < i; j++) {
      sum -= lu[rowOff + j] * out[j];
    }
    out[i] = sum;
  }
  for (let i = n - 1; i >= 0; i--) {
    let sum = out[i];
    const rowOff = i * n;
    for (let j = i + 1; j < n; j++) {
      sum -= lu[rowOff + j] * out[j];
    }
    out[i] = sum / lu[rowOff + i];
  }
}

function buildNodeMap(circuit: ParsedSpiceCircuit): Map<string, number> {
  const map = new Map<string, number>();
  circuit.nodes.forEach((name, idx) => map.set(name, idx));
  return map;
}

function voltageSources(circuit: ParsedSpiceCircuit, input: string) {
  const sources = circuit.elements.filter((el) => el.kind === 'V');
  const drivenIndex = sources.findIndex((el) => el.n1 === input);
  if (drivenIndex >= 0) return { sources, drivenIndex };
  sources.push({ kind: 'V', name: 'Vin', n1: input, n2: '0', value: 0 });
  return { sources, drivenIndex: sources.length - 1 };
}

function stampVoltageSources(
  matrix: Float64Array,
  dimension: number,
  start: number,
  nodes: Map<string, number>,
  sources: SpiceElement[],
): void {
  for (let k = 0; k < sources.length; k++) {
    const branch = start + k;
    const positive = nodes.get(sources[k].n1);
    const negative = nodes.get(sources[k].n2);
    if (positive !== undefined) {
      matrix[positive * dimension + branch] += 1;
      matrix[branch * dimension + positive] += 1;
    }
    if (negative !== undefined) {
      matrix[negative * dimension + branch] -= 1;
      matrix[branch * dimension + negative] -= 1;
    }
  }
}

/** Evaluates the selected input-to-output transfer at every requested frequency. */
export function spiceFrequencyResponseDb(
  circuit: ParsedSpiceCircuit,
  freqs: Float64Array,
  inputNode?: string,
  outputNode?: string,
): Float64Array {
  const out = new Float64Array(freqs.length);
  const nodeMap = buildNodeMap(circuit);
  const input = inputNode ?? circuit.defaultInputNode;
  const outIdx = nodeMap.get(outputNode ?? circuit.defaultOutputNode) ?? 0;
  const { sources, drivenIndex } = voltageSources(circuit, input);

  const numNodes = circuit.nodes.length;
  const inductors = circuit.elements.filter((e) => e.kind === 'L');
  const vcvsList = circuit.elements.filter((e) => e.kind === 'E');

  const lBrStart = numNodes + sources.length;
  const eBrStart = lBrStart + inductors.length;
  const dim = eBrStart + vcvsList.length;

  const aRe = new Float64Array(dim * dim);
  const aIm = new Float64Array(dim * dim);
  const bRe = new Float64Array(dim);
  const bIm = new Float64Array(dim);

  const evalAtFreq = (freqHz: number): number => {
    aRe.fill(0);
    aIm.fill(0);
    bRe.fill(0);
    bIm.fill(0);
    const omega = 2 * Math.PI * freqHz;

    // GMIN shunt
    for (let i = 0; i < numNodes; i++) {
      aRe[i * dim + i] += GMIN;
    }

    // R and C admittance stamps
    for (const el of circuit.elements) {
      if (el.kind === 'R') {
        const g = 1 / el.value;
        const i1 = nodeMap.get(el.n1) ?? -1;
        const i2 = nodeMap.get(el.n2) ?? -1;
        if (i1 >= 0) aRe[i1 * dim + i1] += g;
        if (i2 >= 0) aRe[i2 * dim + i2] += g;
        if (i1 >= 0 && i2 >= 0) {
          aRe[i1 * dim + i2] -= g;
          aRe[i2 * dim + i1] -= g;
        }
      } else if (el.kind === 'C') {
        const yIm = omega * el.value;
        const i1 = nodeMap.get(el.n1) ?? -1;
        const i2 = nodeMap.get(el.n2) ?? -1;
        if (i1 >= 0) aIm[i1 * dim + i1] += yIm;
        if (i2 >= 0) aIm[i2 * dim + i2] += yIm;
        if (i1 >= 0 && i2 >= 0) {
          aIm[i1 * dim + i2] -= yIm;
          aIm[i2 * dim + i1] -= yIm;
        }
      }
    }

    stampVoltageSources(aRe, dim, numNodes, nodeMap, sources);
    bRe[numNodes + drivenIndex] = 1;

    // Inductor branch stamps: V(n1) - V(n2) - (Rs + j*w*L)*I_L = 0
    for (let k = 0; k < inductors.length; k++) {
      const el = inductors[k];
      const br = lBrStart + k;
      const i1 = nodeMap.get(el.n1) ?? -1;
      const i2 = nodeMap.get(el.n2) ?? -1;
      if (i1 >= 0) {
        aRe[i1 * dim + br] += 1;
        aRe[br * dim + i1] += 1;
      }
      if (i2 >= 0) {
        aRe[i2 * dim + br] -= 1;
        aRe[br * dim + i2] -= 1;
      }
      aRe[br * dim + br] -= L_SERIES_R;
      aIm[br * dim + br] -= omega * el.value;
    }

    // VCVS stamps: (V(n1) - V(n2)) - gain * (V(ctrl1) - V(ctrl2)) = 0
    for (let k = 0; k < vcvsList.length; k++) {
      const el = vcvsList[k];
      const br = eBrStart + k;
      const i1 = nodeMap.get(el.n1) ?? -1;
      const i2 = nodeMap.get(el.n2) ?? -1;
      const c1 = nodeMap.get(el.ctrl1 ?? '0') ?? -1;
      const c2 = nodeMap.get(el.ctrl2 ?? '0') ?? -1;
      if (i1 >= 0) {
        aRe[i1 * dim + br] += 1;
        aRe[br * dim + i1] += 1;
      }
      if (i2 >= 0) {
        aRe[i2 * dim + br] -= 1;
        aRe[br * dim + i2] -= 1;
      }
      if (c1 >= 0) aRe[br * dim + c1] -= el.value;
      if (c2 >= 0) aRe[br * dim + c2] += el.value;
    }

    const sol = solveComplexLinear(dim, aRe, aIm, bRe, bIm);
    if (!sol) throw new Error(`SPICE circuit has no unique AC solution at ${freqHz} Hz.`);
    const mag = Math.hypot(sol.re[outIdx], sol.im[outIdx]);
    return Math.max(DB_FLOOR, 20 * Math.log10(Math.max(mag, 1e-12)));
  };

  for (let i = 0; i < freqs.length; i++) {
    out[i] = evalAtFreq(freqs[i]);
  }

  return out;
}

/**
 * Time-domain transient simulation of an arbitrary linear SPICE circuit
 * using pre-factored LU Modified Nodal Analysis with the Trapezoidal Rule.
 */
export function applySpiceCircuit(
  circuit: ParsedSpiceCircuit,
  samples: Float64Array,
  sampleRate: number,
  inputNode?: string,
  outputNode?: string,
): Float64Array {
  const nSamples = samples.length;
  const out = new Float64Array(nSamples);
  if (nSamples === 0) return out;

  const h = 1 / sampleRate;
  const nodeMap = buildNodeMap(circuit);
  const input = inputNode ?? circuit.defaultInputNode;
  const outIdx = nodeMap.get(outputNode ?? circuit.defaultOutputNode) ?? 0;
  const { sources, drivenIndex } = voltageSources(circuit, input);

  const numNodes = circuit.nodes.length;
  const caps = circuit.elements
    .filter((e) => e.kind === 'C')
    .map((e) => ({
      i1: nodeMap.get(e.n1) ?? -1,
      i2: nodeMap.get(e.n2) ?? -1,
      gc: (2 * e.value) / h,
      vPrev: 0,
      iPrev: 0,
    }));

  const inductors = circuit.elements
    .filter((e) => e.kind === 'L')
    .map((e) => ({
      i1: nodeMap.get(e.n1) ?? -1,
      i2: nodeMap.get(e.n2) ?? -1,
      rl: (2 * e.value) / h,
      vPrev: 0,
      iPrev: 0,
    }));

  const vcvsList = circuit.elements.filter((e) => e.kind === 'E');

  const lBrStart = numNodes + sources.length;
  const eBrStart = lBrStart + inductors.length;
  const dim = eBrStart + vcvsList.length;

  // Build constant MNA matrix A once per frame
  const A = new Float64Array(dim * dim);
  for (let i = 0; i < numNodes; i++) {
    A[i * dim + i] += GMIN;
  }

  // Resistors
  for (const el of circuit.elements) {
    if (el.kind === 'R') {
      const g = 1 / el.value;
      const i1 = nodeMap.get(el.n1) ?? -1;
      const i2 = nodeMap.get(el.n2) ?? -1;
      if (i1 >= 0) A[i1 * dim + i1] += g;
      if (i2 >= 0) A[i2 * dim + i2] += g;
      if (i1 >= 0 && i2 >= 0) {
        A[i1 * dim + i2] -= g;
        A[i2 * dim + i1] -= g;
      }
    }
  }

  // Capacitor companion conductances
  for (const cap of caps) {
    if (cap.i1 >= 0) A[cap.i1 * dim + cap.i1] += cap.gc;
    if (cap.i2 >= 0) A[cap.i2 * dim + cap.i2] += cap.gc;
    if (cap.i1 >= 0 && cap.i2 >= 0) {
      A[cap.i1 * dim + cap.i2] -= cap.gc;
      A[cap.i2 * dim + cap.i1] -= cap.gc;
    }
  }

  stampVoltageSources(A, dim, numNodes, nodeMap, sources);

  // Inductor branches
  for (let k = 0; k < inductors.length; k++) {
    const ind = inductors[k];
    const br = lBrStart + k;
    if (ind.i1 >= 0) {
      A[ind.i1 * dim + br] += 1;
      A[br * dim + ind.i1] += 1;
    }
    if (ind.i2 >= 0) {
      A[ind.i2 * dim + br] -= 1;
      A[br * dim + ind.i2] -= 1;
    }
    A[br * dim + br] -= ind.rl + L_SERIES_R;
  }

  // VCVS branches
  for (let k = 0; k < vcvsList.length; k++) {
    const el = vcvsList[k];
    const br = eBrStart + k;
    const i1 = nodeMap.get(el.n1) ?? -1;
    const i2 = nodeMap.get(el.n2) ?? -1;
    const c1 = nodeMap.get(el.ctrl1 ?? '0') ?? -1;
    const c2 = nodeMap.get(el.ctrl2 ?? '0') ?? -1;
    if (i1 >= 0) {
      A[i1 * dim + br] += 1;
      A[br * dim + i1] += 1;
    }
    if (i2 >= 0) {
      A[i2 * dim + br] -= 1;
      A[br * dim + i2] -= 1;
    }
    if (c1 >= 0) A[br * dim + c1] -= el.value;
    if (c2 >= 0) A[br * dim + c2] += el.value;
  }

  const fact = luFactorize(dim, A);
  if (!fact) {
    throw new Error('SPICE circuit has no unique transient solution.');
  }

  const rhs = new Float64Array(dim);
  const sol = new Float64Array(dim);

  const dcRhs = new Float64Array(dim);
  for (let k = 0; k < sources.length; k++) {
    dcRhs[numNodes + k] = sources[k].value;
  }
  for (let n = 0; n < nSamples; n++) {
    rhs.set(dcRhs);
    rhs[numNodes + drivenIndex] += samples[n];

    // Capacitor history currents
    for (let k = 0; k < caps.length; k++) {
      const cap = caps[k];
      const iHist = cap.gc * cap.vPrev + cap.iPrev;
      if (cap.i1 >= 0) rhs[cap.i1] += iHist;
      if (cap.i2 >= 0) rhs[cap.i2] -= iHist;
    }

    // Inductor history voltages
    for (let k = 0; k < inductors.length; k++) {
      const ind = inductors[k];
      rhs[lBrStart + k] = -(ind.vPrev + ind.rl * ind.iPrev);
    }

    luSolveInto(fact, rhs, sol);

    // Update companion states
    for (let k = 0; k < caps.length; k++) {
      const cap = caps[k];
      const v1 = cap.i1 >= 0 ? sol[cap.i1] : 0;
      const v2 = cap.i2 >= 0 ? sol[cap.i2] : 0;
      const vCurr = v1 - v2;
      const iHist = cap.gc * cap.vPrev + cap.iPrev;
      cap.iPrev = cap.gc * vCurr - iHist;
      cap.vPrev = vCurr;
    }

    for (let k = 0; k < inductors.length; k++) {
      const ind = inductors[k];
      const v1 = ind.i1 >= 0 ? sol[ind.i1] : 0;
      const v2 = ind.i2 >= 0 ? sol[ind.i2] : 0;
      ind.vPrev = v1 - v2;
      ind.iPrev = sol[lBrStart + k];
    }

    const y = sol[outIdx];
    out[n] = Number.isFinite(y) ? y : 0;
  }

  return out;
}
