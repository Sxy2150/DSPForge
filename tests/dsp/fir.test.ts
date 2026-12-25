import { describe, expect, it } from 'vitest';
import { applyFir, designFir, firFrequencyResponseDb } from '../../src/dsp/fir';
import { computeSpectrum } from '../../src/dsp/fft';

describe('Windowed-Sinc FIR filter designer', () => {
  const sampleRate = 10000;

  it('designs symmetric lowpass FIR with unity DC gain and strong stopband rejection', () => {
    const design = designFir({
      mode: 'lowpass',
      order: 64,
      cutoffLowHz: 500,
      cutoffHighHz: 1500,
      window: 'hamming',
      sampleRate,
    });

    expect(design.taps.length).toBe(65);
    for (let i = 0; i < 32; i++) {
      expect(design.taps[i]).toBeCloseTo(design.taps[64 - i], 10);
    }

    const resp = firFrequencyResponseDb(design.taps, new Float64Array([0, 100, 2000]), sampleRate);
    expect(resp[0]).toBeCloseTo(0, 3);
    expect(Math.abs(resp[1])).toBeLessThan(0.5);
    expect(resp[2]).toBeLessThan(-40);
  });

  it('auto-enforces even order (Type I odd taps) for highpass and achieves unity Nyquist gain', () => {
    const design = designFir({
      mode: 'highpass',
      order: 63,
      cutoffLowHz: 1500,
      cutoffHighHz: 2500,
      window: 'hamming',
      sampleRate,
    });

    expect(design.order % 2).toBe(0);
    expect(design.taps.length % 2).toBe(1);

    const resp = firFrequencyResponseDb(design.taps, new Float64Array([0, 4500, 5000]), sampleRate);
    expect(resp[0]).toBeLessThan(-40);
    expect(Math.abs(resp[1])).toBeLessThan(0.5);
    expect(resp[2]).toBeCloseTo(0, 2);
  });

  it('designs bandpass and bandstop FIR with expected pass/stop gains', () => {
    const bp = designFir({
      mode: 'bandpass',
      order: 80,
      cutoffLowHz: 800,
      cutoffHighHz: 1600,
      window: 'hamming',
      sampleRate,
    });
    const bpResp = firFrequencyResponseDb(bp.taps, new Float64Array([100, 1200, 3500]), sampleRate);
    expect(bpResp[0]).toBeLessThan(-35);
    expect(bpResp[1]).toBeCloseTo(0, 2);
    expect(bpResp[2]).toBeLessThan(-35);

    const bs = designFir({
      mode: 'bandstop',
      order: 81,
      cutoffLowHz: 800,
      cutoffHighHz: 1600,
      window: 'hamming',
      sampleRate,
    });
    expect(bs.taps.length % 2).toBe(1);
    const bsResp = firFrequencyResponseDb(bs.taps, new Float64Array([0, 1200, 5000]), sampleRate);
    expect(Math.abs(bsResp[0])).toBeLessThan(0.2);
    expect(bsResp[1]).toBeLessThan(-35);
    expect(Math.abs(bsResp[2])).toBeLessThan(0.2);
  });

  it('attenuates high-frequency tone in time-domain convolution', () => {
    const N = 4096;
    const raw = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      raw[i] =
        1.0 * Math.sin((2 * Math.PI * 100 * i) / sampleRate) +
        1.0 * Math.sin((2 * Math.PI * 2200 * i) / sampleRate);
    }
    const design = designFir({
      mode: 'lowpass',
      order: 64,
      cutoffLowHz: 500,
      cutoffHighHz: 1500,
      window: 'hamming',
      sampleRate,
    });
    const filtered = applyFir(raw, design.taps);
    const spec = computeSpectrum(filtered.subarray(256), sampleRate, { size: 2048, window: 'hann' });
    const bin2200 = Math.round((2200 * 2048) / sampleRate);
    expect(spec.peaks.length).toBeGreaterThanOrEqual(1);
    expect(Math.abs(spec.peaks[0].freqHz - 100)).toBeLessThan(2);
    expect(Math.abs(spec.peaks[0].magDb)).toBeLessThan(0.6);
    expect(spec.magDb[bin2200]).toBeLessThan(-35);
  });
});
