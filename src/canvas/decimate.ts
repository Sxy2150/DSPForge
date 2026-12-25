export type DecimationResult =
  | {
      mode: 'direct';
      startIndex: number;
      endIndex: number;
    }
  | {
      mode: 'minmax';
      buckets: number;
      mins: Float64Array;
      maxs: Float64Array;
      bucketCenters: Float64Array;
    };

/**
 * Min-Max pixel-column decimation:
 * When the visible sample range exceeds 2 * pixelWidth, compresses each pixel column
 * into its exact (min, max) envelope in O(N) time so 1-sample transient spikes are never lost.
 */
export function decimateMinMax(
  data: Float64Array,
  startIndex: number,
  endIndex: number,
  pixelWidth: number,
): DecimationResult {
  const safeLen = data.length;
  if (safeLen === 0 || pixelWidth <= 0) {
    return { mode: 'direct', startIndex: 0, endIndex: 0 };
  }

  const s = Math.max(0, Math.min(safeLen - 1, Math.floor(startIndex)));
  const e = Math.max(s, Math.min(safeLen - 1, Math.ceil(endIndex)));
  const visibleCount = e - s + 1;
  const buckets = Math.max(1, Math.floor(pixelWidth));

  if (visibleCount <= buckets * 2) {
    return { mode: 'direct', startIndex: s, endIndex: e };
  }

  const mins = new Float64Array(buckets);
  const maxs = new Float64Array(buckets);
  const bucketCenters = new Float64Array(buckets);
  const step = visibleCount / buckets;

  for (let b = 0; b < buckets; b++) {
    const bStart = s + Math.floor(b * step);
    const bEnd = Math.min(e, s + Math.floor((b + 1) * step) - 1);
    const last = Math.max(bStart, bEnd);

    let minVal = data[bStart];
    let maxVal = minVal;
    for (let i = bStart + 1; i <= last; i++) {
      const v = data[i];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }

    mins[b] = minVal;
    maxs[b] = maxVal;
    bucketCenters[b] = 0.5 * (bStart + last);
  }

  return {
    mode: 'minmax',
    buckets,
    mins,
    maxs,
    bucketCenters,
  };
}
