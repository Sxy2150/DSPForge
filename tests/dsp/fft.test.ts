import { describe, expect, it } from 'vitest';
import { computeSpectrum } from '../../src/dsp/fft';
import { generateWindow } from '../../src/dsp/windows';
import type { WindowType } from '../../src/types/signal';

function makeSine(freqHz: number, amplitude: number, sampleRate: number, length: number): Float64Array {
  const out = new Float64Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

describe('Window functions', () => {
  it('computes accurate coherent gain for all supported windows', () => {
    const types: WindowType[] = ['rectangular', 'hann', 'hamming', 'blackman'];
    for (const type of types) {
      const w = generateWindow(type, 1024);
      expect(w.weights.length).toBe(1024);
      let sum = 0;
      for (let i = 0; i < w.weights.length; i++) sum += w.weights[i];
      expect(w.coherentGain).toBeCloseTo(sum / 1024, 10);
      expect(w.coherentGain).toBeGreaterThan(0.3);
      expect(w.coherentGain).toBeLessThanOrEqual(1.0);
    }
  });
});

describe('Radix-2 FFT spectrum accuracy', () => {
  const sampleRate = 16384;
  const fftSize = 4096;

  it.each<WindowType>(['rectangular', 'hann', 'hamming', 'blackman'])(
    'measures 1000 Hz 1.0 V sine accurately with %s window',
    (windowType) => {
      const samples = makeSine(1000, 1.0, sampleRate, fftSize);
      const spec = computeSpectrum(samples, sampleRate, { size: fftSize, window: windowType });

      expect(spec.freqs.length).toBe(fftSize / 2 + 1);
      expect(spec.peaks.length).toBeGreaterThanOrEqual(1);

      const top = spec.peaks[0];
      expect(Math.abs(top.freqHz - 1000)).toBeLessThan(1.5);
      expect(Math.abs(top.magLinear - 1.0)).toBeLessThan(0.03);
      expect(Math.abs(top.magDb - 0)).toBeLessThan(0.3);
    },
  );

  it('resolves dual-tone frequencies and ~6 dB amplitude ratio', () => {
    const samples = new Float64Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      samples[i] =
        1.0 * Math.sin((2 * Math.PI * 250 * i) / sampleRate) +
        0.5 * Math.sin((2 * Math.PI * 1200 * i) / sampleRate);
    }
    const spec = computeSpectrum(samples, sampleRate, { size: fftSize, window: 'hann' });
    expect(spec.peaks.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs(spec.peaks[0].freqHz - 250)).toBeLessThan(2);
    expect(Math.abs(spec.peaks[1].freqHz - 1200)).toBeLessThan(2);
    const dbDiff = spec.peaks[0].magDb - spec.peaks[1].magDb;
    expect(dbDiff).toBeGreaterThan(5.5);
    expect(dbDiff).toBeLessThan(6.5);
  });

  it('zero-pads inputs shorter than fftSize without NaN', () => {
    const shortInput = makeSine(400, 1.0, 8192, 300);
    const spec = computeSpectrum(shortInput, 8192, { size: 1024, window: 'hann' });
    expect(spec.magDb.length).toBe(513);
    for (let i = 0; i < spec.magDb.length; i++) {
      expect(Number.isFinite(spec.magDb[i])).toBe(true);
    }
  });

  it('keeps a DC level without inventing an AC peak with a Hann window', () => {
    const spec = computeSpectrum(new Float64Array(fftSize).fill(1), sampleRate, {
      size: fftSize,
      window: 'hann',
    });
    expect(spec.magLinear[0]).toBe(1);
    expect(spec.peaks).toEqual([]);
  });

  it.each<WindowType>(['rectangular', 'hann'])('ranks Nyquist alongside other peaks (%s)', (window) => {
    const samples = makeSine(1250, 0.1, sampleRate, fftSize);
    for (let n = 0; n < samples.length; n++) samples[n] += n % 2 === 0 ? 1 : -1;
    const { peaks } = computeSpectrum(samples, sampleRate, { size: fftSize, window });
    expect(peaks[0].freqHz).toBe(sampleRate / 2);
    expect(peaks[0].magLinear).toBeCloseTo(1);
    expect(peaks[1].freqHz).toBeCloseTo(1250, 1);
  });

  it('preserves a two-sample input with the default Hann setting', () => {
    const spec = computeSpectrum(Float64Array.of(1, -1), sampleRate, { size: fftSize, window: 'hann' });
    expect(spec.magLinear.at(-1)).toBeCloseTo(1);
  });
});
