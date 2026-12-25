import type { SignalMetrics, SpectrumPeak } from '../types/signal';

export function computeMetrics(
  samples: Float64Array,
  peaks: SpectrumPeak[],
  magLinear: Float64Array | null,
): SignalMetrics {
  const n = samples.length;
  if (n === 0) {
    return { min: 0, max: 0, vpp: 0, rms: 0, dc: 0, dominantFreqHz: 0, snrDb: null };
  }

  let min = samples[0];
  let max = samples[0];
  let sum = 0;
  let sumSq = 0;

  for (let i = 0; i < n; i++) {
    const v = samples[i];
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    sumSq += v * v;
  }

  const dc = sum / n;
  const rms = Math.sqrt(sumSq / n);
  const vpp = max - min;
  const dominantFreqHz = peaks.length > 0 ? peaks[0].freqHz : 0;

  let snrDb: number | null = null;
  if (magLinear && peaks.length > 0 && magLinear.length > 4) {
    const peakBin = peaks[0].bin;
    let sigPower = 0;
    let noisePower = 0;
    const guardRadius = 3;
    for (let k = 1; k < magLinear.length; k++) {
      const p = magLinear[k] * magLinear[k];
      if (Math.abs(k - peakBin) <= guardRadius) {
        sigPower += p;
      } else {
        noisePower += p;
      }
    }
    if (sigPower > 1e-18 && noisePower > 1e-18) {
      snrDb = 10 * Math.log10(sigPower / noisePower);
    }
  }

  return {
    min,
    max,
    vpp,
    rms,
    dc,
    dominantFreqHz,
    snrDb,
  };
}
