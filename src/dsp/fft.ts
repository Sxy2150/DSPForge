import type { SpectrumPeak, WindowType } from '../types/signal';
import { generateWindow } from './windows';

export interface SpectrumOptions {
  size: number;
  window: WindowType;
  maxPeaks?: number;
}

export interface SpectrumResult {
  fftSize: number;
  freqs: Float64Array;
  magLinear: Float64Array;
  magDb: Float64Array;
  peaks: SpectrumPeak[];
}

const DB_FLOOR = -120;

export function normalizeFftSize(requested: number): number {
  const clamped = Math.max(64, Math.min(65536, Math.round(requested)));
  let p = 64;
  while (p < clamped && p < 65536) {
    p <<= 1;
  }
  return p;
}

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT.
 * `re` and `im` must have equal power-of-two lengths.
 */
export function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  // Butterfly stages
  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < halfLen; j++) {
        const uIdx = i + j;
        const vIdx = uIdx + halfLen;
        const vRe = re[vIdx] * wRe - im[vIdx] * wIm;
        const vIm = re[vIdx] * wIm + im[vIdx] * wRe;

        re[vIdx] = re[uIdx] - vRe;
        im[vIdx] = im[uIdx] - vIm;
        re[uIdx] += vRe;
        im[uIdx] += vIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

export function findSpectrumPeaks(
  freqs: Float64Array,
  magLinear: Float64Array,
  magDb: Float64Array,
  sampleRate: number,
  fftSize: number,
  maxPeaks = 3,
): SpectrumPeak[] {
  const bins = magLinear.length;
  if (bins < 3 || maxPeaks <= 0) return [];

  let maxMag = 0;
  for (let i = 1; i < bins; i++) {
    if (magLinear[i] > maxMag) maxMag = magLinear[i];
  }
  if (maxMag <= 1e-10) return [];

  const threshold = maxMag * 0.02;
  const candidates: SpectrumPeak[] = [];
  const df = sampleRate / fftSize;
  const nyquist = bins - 1;
  const nyquistIsPeak =
    magLinear[nyquist] >= threshold && magLinear[nyquist] > magLinear[nyquist - 1] / 2;
  if (nyquistIsPeak) {
    candidates.push({
      bin: nyquist,
      freqHz: freqs[nyquist],
      magDb: magDb[nyquist],
      magLinear: magLinear[nyquist],
    });
  }

  for (let k = 1; k < bins - 1; k++) {
    if (k === nyquist - 1 && nyquistIsPeak) break;
    const y0 = magLinear[k - 1];
    const y1 = magLinear[k];
    const y2 = k === nyquist - 1 ? 2 * magLinear[k + 1] : magLinear[k + 1];
    if (y1 >= y0 && y1 > y2 && y1 >= threshold) {
      const db0 = magDb[k - 1];
      const db1 = magDb[k];
      const db2 = Math.max(DB_FLOOR, 20 * Math.log10(Math.max(y2, 1e-12)));
      const useLogInterp = db1 - Math.min(db0, db2) < 35;

      let delta = 0;
      let peakDb = db1;

      if (useLogInterp) {
        const denom = db0 - 2 * db1 + db2;
        if (Math.abs(denom) > 1e-12) {
          delta = Math.max(-0.5, Math.min(0.5, (0.5 * (db0 - db2)) / denom));
          const boost = Math.max(0, Math.min(1.6, -0.25 * (db0 - db2) * delta));
          peakDb = db1 + boost;
        }
      } else {
        const denom = y0 - 2 * y1 + y2;
        if (Math.abs(denom) > 1e-12) {
          delta = Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom));
        }
      }

      const freqHz = Math.max(0, (k + delta) * df);
      const boundedLinear = Math.pow(10, peakDb / 20);
      candidates.push({
        bin: k,
        freqHz,
        magDb: Math.max(DB_FLOOR, peakDb),
        magLinear: boundedLinear,
      });
    }
  }

  candidates.sort((a, b) => b.magLinear - a.magLinear);

  const selected: SpectrumPeak[] = [];
  const minSeparationBins = 3;
  for (const cand of candidates) {
    if (selected.length >= maxPeaks) break;
    if (selected.every((p) => Math.abs(p.bin - cand.bin) >= minSeparationBins)) {
      selected.push(cand);
    }
  }

  return selected;
}

export function computeSpectrum(
  samples: Float64Array,
  sampleRate: number,
  options: SpectrumOptions,
): SpectrumResult {
  const fftSize = normalizeFftSize(options.size);
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);

  const activeLen = Math.min(samples.length, fftSize);
  const startOffset = samples.length > fftSize ? samples.length - fftSize : 0;
  const window = activeLen <= 2 ? 'rectangular' : options.window;
  const { weights, coherentGain } = generateWindow(window, activeLen);
  // Remove the mean before windowing so DC does not leak into the AC peak search.
  let sum = 0;
  for (let i = 0; i < activeLen; i++) {
    sum += samples[startOffset + i];
  }
  const mean = activeLen > 0 ? sum / activeLen : 0;

  for (let i = 0; i < activeLen; i++) {
    re[i] = (samples[startOffset + i] - mean) * weights[i];
  }

  fftInPlace(re, im);

  const half = (fftSize >> 1) + 1;
  const freqs = new Float64Array(half);
  const magLinear = new Float64Array(half);
  const magDb = new Float64Array(half);

  const df = sampleRate / fftSize;
  const normBase = activeLen > 0 ? activeLen * coherentGain : 1;

  for (let k = 0; k < half; k++) {
    freqs[k] = k * df;
    const rawMag = Math.hypot(re[k], im[k]);
    const scale = k === 0 || k === half - 1 ? 1 / normBase : 2 / normBase;
    const linear = rawMag * scale;
    magLinear[k] = linear;
    magDb[k] = Math.max(DB_FLOOR, 20 * Math.log10(Math.max(linear, 1e-12)));
  }

  const peaks = findSpectrumPeaks(
    freqs,
    magLinear,
    magDb,
    sampleRate,
    fftSize,
    options.maxPeaks ?? 3,
  );
  magLinear[0] = Math.abs(mean);
  magDb[0] = Math.max(DB_FLOOR, 20 * Math.log10(Math.max(magLinear[0], 1e-12)));

  return {
    fftSize,
    freqs,
    magLinear,
    magDb,
    peaks,
  };
}
