import type { WindowType } from '../types/signal';

export interface WindowResult {
  weights: Float64Array;
  coherentGain: number;
}

export function generateWindow(type: WindowType, length: number): WindowResult {
  if (length <= 0) {
    return { weights: new Float64Array(0), coherentGain: 1 };
  }
  const weights = new Float64Array(length);
  if (length === 1) {
    weights[0] = 1;
    return { weights, coherentGain: 1 };
  }

  const denom = length - 1;
  let sum = 0;

  for (let i = 0; i < length; i++) {
    let w = 1;
    const phase = (2 * Math.PI * i) / denom;
    switch (type) {
      case 'rectangular':
        w = 1;
        break;
      case 'hann':
        w = 0.5 * (1 - Math.cos(phase));
        break;
      case 'hamming':
        w = 0.54 - 0.46 * Math.cos(phase);
        break;
      case 'blackman':
        w = 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
        break;
    }
    weights[i] = w;
    sum += w;
  }

  return {
    weights,
    coherentGain: sum > 0 ? sum / length : 1,
  };
}
