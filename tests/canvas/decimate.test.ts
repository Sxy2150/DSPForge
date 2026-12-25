import { describe, expect, it } from 'vitest';
import { decimateMinMax } from '../../src/canvas/decimate';

describe('Min-Max pixel-column decimation', () => {
  it('preserves a single-sample transient spike inside 100,000 samples', () => {
    const data = new Float64Array(100_000);
    data[54_321] = 9.5;
    data[77_777] = -8.25;

    const result = decimateMinMax(data, 0, data.length - 1, 800);
    expect(result.mode).toBe('minmax');
    if (result.mode !== 'minmax') throw new Error('Expected minmax mode');
    expect(result.buckets).toBe(800);

    let maxSeen = -Infinity;
    let minSeen = Infinity;
    for (let i = 0; i < result.buckets; i++) {
      if (result.maxs[i] > maxSeen) maxSeen = result.maxs[i];
      if (result.mins[i] < minSeen) minSeen = result.mins[i];
    }

    expect(maxSeen).toBe(9.5);
    expect(minSeen).toBe(-8.25);
  });

  it('returns direct mode when visible sample count fits within 2x pixel width', () => {
    const data = new Float64Array([1, 2, 3, 4, 5]);
    const result = decimateMinMax(data, 0, 4, 400);
    expect(result.mode).toBe('direct');
    if (result.mode !== 'direct') throw new Error('Expected direct mode');
    expect(result.startIndex).toBe(0);
    expect(result.endIndex).toBe(4);
  });
});
