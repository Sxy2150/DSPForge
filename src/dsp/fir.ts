import type { FilterMode, FirDesignResult, WindowType } from '../types/signal';
import { generateWindow } from './windows';

export interface FirDesignInput {
  mode: FilterMode;
  order: number;
  cutoffLowHz: number;
  cutoffHighHz: number;
  window: WindowType;
  sampleRate: number;
}

const DB_FLOOR = -120;

function clampCutoffs(
  mode: FilterMode,
  cutoffLowHz: number,
  cutoffHighHz: number,
  sampleRate: number,
): { lowHz: number; highHz: number } {
  const minHz = sampleRate * 0.001;
  const maxHz = sampleRate * 0.495;
  const lowHz = Math.max(minHz, Math.min(maxHz, cutoffLowHz));
  let highHz = Math.max(minHz, Math.min(maxHz, cutoffHighHz));

  if (mode === 'bandpass' || mode === 'bandstop') {
    const minGap = sampleRate * 0.005;
    if (highHz < lowHz + minGap) {
      highHz = Math.min(maxHz, lowHz + minGap);
    }
    const adjustedLow = Math.min(lowHz, Math.max(minHz, highHz - minGap));
    return { lowHz: adjustedLow, highHz };
  }

  return { lowHz, highHz };
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-12) return 1;
  return Math.sin(x) / x;
}

export function designFir(input: FirDesignInput): FirDesignResult {
  const sampleRate = Math.max(10, input.sampleRate);
  let order = Math.max(4, Math.min(255, Math.round(input.order)));

  // Highpass and bandstop require even order (odd tap count, Type I linear-phase FIR)
  if ((input.mode === 'highpass' || input.mode === 'bandstop') && order % 2 !== 0) {
    order = order < 255 ? order + 1 : order - 1;
  }

  const { lowHz, highHz } = clampCutoffs(input.mode, input.cutoffLowHz, input.cutoffHighHz, sampleRate);
  const f1 = lowHz / sampleRate;
  const f2 = highHz / sampleRate;

  const numTaps = order + 1;
  const half = order / 2;
  const taps = new Float64Array(numTaps);
  const { weights } = generateWindow(input.window, numTaps);

  for (let n = 0; n < numTaps; n++) {
    const k = n - half;
    const lp1 = 2 * f1 * sinc(2 * Math.PI * f1 * k);
    const lp2 = 2 * f2 * sinc(2 * Math.PI * f2 * k);
    const delta = Math.abs(k) < 1e-12 ? 1 : 0;

    let h = 0;
    switch (input.mode) {
      case 'lowpass':
        h = lp1;
        break;
      case 'highpass':
        h = delta - lp1;
        break;
      case 'bandpass':
        h = lp2 - lp1;
        break;
      case 'bandstop':
        h = delta - (lp2 - lp1);
        break;
    }
    taps[n] = h * weights[n];
  }

  // Normalize passband gain
  let omegaRef = 0;
  if (input.mode === 'highpass') {
    omegaRef = Math.PI;
  } else if (input.mode === 'bandpass') {
    omegaRef = Math.PI * (f1 + f2);
  }

  let refRe = 0;
  let refIm = 0;
  for (let n = 0; n < numTaps; n++) {
    const angle = omegaRef * n;
    refRe += taps[n] * Math.cos(angle);
    refIm -= taps[n] * Math.sin(angle);
  }
  const refGain = Math.hypot(refRe, refIm);
  if (refGain > 1e-12) {
    for (let n = 0; n < numTaps; n++) {
      taps[n] /= refGain;
    }
  }

  return {
    family: 'fir',
    mode: input.mode,
    order,
    taps,
    sampleRate,
    cutoffLowHz: lowHz,
    cutoffHighHz: highHz,
    window: input.window,
  };
}

export function applyFir(samples: Float64Array, taps: Float64Array): Float64Array {
  const nLen = samples.length;
  const mLen = taps.length;
  const out = new Float64Array(nLen);
  if (nLen === 0 || mLen === 0) return out;

  for (let n = 0; n < nLen; n++) {
    let acc = 0;
    const kMax = Math.min(n + 1, mLen);
    for (let k = 0; k < kMax; k++) {
      acc += taps[k] * samples[n - k];
    }
    out[n] = acc;
  }

  return out;
}

export function firFrequencyResponseDb(
  taps: Float64Array,
  freqs: Float64Array,
  sampleRate: number,
): Float64Array {
  const out = new Float64Array(freqs.length);
  const mLen = taps.length;

  for (let i = 0; i < freqs.length; i++) {
    const omega = (2 * Math.PI * freqs[i]) / sampleRate;
    let re = 0;
    let im = 0;
    for (let n = 0; n < mLen; n++) {
      const angle = omega * n;
      re += taps[n] * Math.cos(angle);
      im -= taps[n] * Math.sin(angle);
    }
    const mag = Math.hypot(re, im);
    out[i] = Math.max(DB_FLOOR, 20 * Math.log10(Math.max(mag, 1e-12)));
  }

  return out;
}
