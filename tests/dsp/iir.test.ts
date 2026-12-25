import { describe, expect, it } from 'vitest';
import { applySos, designButterworthSos, sosFrequencyResponseDb } from '../../src/dsp/iir';

describe('Butterworth SOS IIR filter designer', () => {
  const sampleRate = 10000;

  it('hits -3.01 dB at cutoff for 4th-order lowpass with flat passband and steep stopband', () => {
    const design = designButterworthSos({
      mode: 'lowpass',
      order: 4,
      cutoffLowHz: 1000,
      cutoffHighHz: 2000,
      sampleRate,
    });
    expect(design.sections.length).toBe(2);

    const resp = sosFrequencyResponseDb(design.sections, new Float64Array([0, 1000, 3000]), sampleRate);
    expect(Math.abs(resp[0])).toBeLessThan(0.02);
    expect(Math.abs(resp[1] - -3.0103)).toBeLessThan(0.1);
    expect(resp[2]).toBeLessThan(-35);
  });

  it('hits -3.01 dB at cutoff for 4th-order highpass with unity Nyquist gain', () => {
    const design = designButterworthSos({
      mode: 'highpass',
      order: 4,
      cutoffLowHz: 1000,
      cutoffHighHz: 2000,
      sampleRate,
    });

    const resp = sosFrequencyResponseDb(design.sections, new Float64Array([200, 1000, 5000]), sampleRate);
    expect(resp[0]).toBeLessThan(-40);
    expect(Math.abs(resp[1] - -3.0103)).toBeLessThan(0.1);
    expect(Math.abs(resp[2])).toBeLessThan(0.02);
  });

  it('hits -3.01 dB at both band edges for 3rd-order bandpass and bandstop', () => {
    const bp = designButterworthSos({
      mode: 'bandpass',
      order: 3,
      cutoffLowHz: 500,
      cutoffHighHz: 1500,
      sampleRate,
    });
    expect(bp.sections.length).toBe(3);
    const bpResp = sosFrequencyResponseDb(bp.sections, new Float64Array([100, 500, 950, 1500, 4000]), sampleRate);
    expect(bpResp[0]).toBeLessThan(-35);
    expect(Math.abs(bpResp[1] - -3.0103)).toBeLessThan(0.15);
    expect(Math.abs(bpResp[2])).toBeLessThan(0.5);
    expect(Math.abs(bpResp[3] - -3.0103)).toBeLessThan(0.15);
    expect(bpResp[4]).toBeLessThan(-35);

    const bs = designButterworthSos({
      mode: 'bandstop',
      order: 3,
      cutoffLowHz: 500,
      cutoffHighHz: 1500,
      sampleRate,
    });
    expect(bs.sections.length).toBe(3);
    const bsResp = sosFrequencyResponseDb(bs.sections, new Float64Array([0, 500, 930, 1500, 5000]), sampleRate);
    expect(Math.abs(bsResp[0])).toBeLessThan(0.05);
    expect(Math.abs(bsResp[1] - -3.0103)).toBeLessThan(0.15);
    expect(bsResp[2]).toBeLessThan(-40);
    expect(Math.abs(bsResp[3] - -3.0103)).toBeLessThan(0.15);
    expect(Math.abs(bsResp[4])).toBeLessThan(0.05);
  });

  it('remains numerically stable at order 8 with very low normalized cutoff (50 Hz @ 48 kHz)', () => {
    const design = designButterworthSos({
      mode: 'lowpass',
      order: 8,
      cutoffLowHz: 50,
      cutoffHighHz: 500,
      sampleRate: 48000,
    });
    expect(design.sections.length).toBe(4);

    const impulse = new Float64Array(48000);
    impulse[0] = 1.0;
    const out = applySos(impulse, design.sections);

    for (let i = 0; i < out.length; i++) {
      expect(Number.isFinite(out[i])).toBe(true);
    }
    expect(Math.abs(out[out.length - 1])).toBeLessThan(1e-4);
  });
});
