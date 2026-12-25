import { describe, expect, it } from 'vitest';
import { compileFormula } from '../../src/sources/formula';

describe('Safe custom signal math formula compiler', () => {
  it('evaluates trigonometric, exponential, and power expressions accurately', () => {
    const fn = compileFormula('exp(-10*t) * sin(2*pi*5*t) + 0.25 * 2^2');
    expect(fn(0, 0, 1000)).toBeCloseTo(1.0, 6);
    expect(fn(0.05, 50, 1000)).toBeCloseTo(Math.exp(-0.5) * 1.0 + 1.0, 6);
  });

  it('supports square, saw, tri, pulse, and sinc helper functions', () => {
    expect(compileFormula('square(0.5)')(0, 0, 1000)).toBe(1);
    expect(compileFormula('square(4.5)')(0, 0, 1000)).toBe(-1);
    expect(compileFormula('sinc(0)')(0, 0, 1000)).toBe(1);
    expect(compileFormula('pulse(0.1, 0.2)')(0, 0, 1000)).toBe(1);
    expect(compileFormula('pulse(3.14, 0.2)')(0, 0, 1000)).toBe(0);
  });

  it('rejects unknown identifiers and syntax errors safely', () => {
    expect(() => compileFormula('window.alert(1)')).toThrow();
    expect(() => compileFormula('sin(2*pi*t')).toThrow(/parenthesis|\)/i);
    expect(() => compileFormula('')).toThrow();
  });
});
