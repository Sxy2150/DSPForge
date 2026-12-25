import { describe, expect, it } from 'vitest';
import { designAnalogCircuit, suggestAnalogParams } from '../../src/dsp/analog';
import { applySos, sosFrequencyResponseDb } from '../../src/dsp/iir';

describe('Analog circuit parametric modeling (RC / RLC / Sallen-Key)', () => {
  it('models 1st-order RC lowpass with accurate -3.01 dB cutoff', () => {
    // R = 1 kOhm, C = 100 nF -> fc = 1591.55 Hz
    const sampleRate = 100_000;
    const design = designAnalogCircuit(
      {
        topology: 'rc-lp',
        rOhm: 1000,
        r2Ohm: 1000,
        cFarad: 100e-9,
        c2Farad: 50e-9,
        lHenry: 1e-3,
      },
      sampleRate,
    );

    expect(design.fcHz).toBeCloseTo(1591.55, 1);
    expect(design.order).toBe(1);
    const resp = sosFrequencyResponseDb(
      design.sections,
      new Float64Array([0, design.fcHz, design.fcHz * 10]),
      sampleRate,
    );
    expect(resp[0]).toBeCloseTo(0, 2);
    expect(Math.abs(resp[1] - -3.01)).toBeLessThan(0.15);
    expect(resp[2]).toBeLessThan(-19);
  });

  it('models 1st-order RC highpass with DC blocking and unity high-frequency gain', () => {
    const sampleRate = 100_000;
    const design = designAnalogCircuit(
      {
        topology: 'rc-hp',
        rOhm: 1000,
        r2Ohm: 1000,
        cFarad: 100e-9,
        c2Farad: 50e-9,
        lHenry: 1e-3,
      },
      sampleRate,
    );

    const resp = sosFrequencyResponseDb(
      design.sections,
      new Float64Array([0, design.fcHz, 45_000]),
      sampleRate,
    );
    expect(resp[0]).toBeLessThan(-100);
    expect(Math.abs(resp[1] - -3.01)).toBeLessThan(0.15);
    expect(Math.abs(resp[2])).toBeLessThan(0.2);
  });

  it('models 2 MHz RF Series RLC bandpass and notch accurately at 50 MHz sample rate', () => {
    // f0 = 2 MHz: L = 10 uH -> C = 1 / ((2*pi*2e6)^2 * 10e-6) = 633.257 pF, R = 25 Ohm -> Q ~ 5.03
    const sampleRate = 50_000_000;
    const L = 10e-6;
    const C = 1 / ((2 * Math.PI * 2e6) ** 2 * L);

    const bp = designAnalogCircuit(
      { topology: 'rlc-bp', rOhm: 25, r2Ohm: 25, cFarad: C, c2Farad: C, lHenry: L },
      sampleRate,
    );
    expect(bp.fcHz).toBeCloseTo(2_000_000, -1);
    expect(bp.qFactor!).toBeCloseTo(5.0265, 2);

    const bpResp = sosFrequencyResponseDb(
      bp.sections,
      new Float64Array([100_000, 2_000_000, 10_000_000]),
      sampleRate,
    );
    expect(bpResp[0]).toBeLessThan(-35);
    expect(Math.abs(bpResp[1])).toBeLessThan(0.2);
    expect(bpResp[2]).toBeLessThan(-25);

    const bs = designAnalogCircuit(
      { topology: 'rlc-bs', rOhm: 25, r2Ohm: 25, cFarad: C, c2Farad: C, lHenry: L },
      sampleRate,
    );
    const bsResp = sosFrequencyResponseDb(
      bs.sections,
      new Float64Array([0, 2_000_000, 20_000_000]),
      sampleRate,
    );
    expect(Math.abs(bsResp[0])).toBeLessThan(0.05);
    expect(bsResp[1]).toBeLessThan(-35);
    expect(Math.abs(bsResp[2])).toBeLessThan(0.3);
  });

  it('models Butterworth Unity-Gain Sallen-Key lowpass (R1=R2, C1=2*C2 -> Q=0.7071)', () => {
    const sampleRate = 200_000;
    const design = designAnalogCircuit(
      {
        topology: 'sallen-key-lp',
        rOhm: 1000,
        r2Ohm: 1000,
        cFarad: 200e-9,
        c2Farad: 100e-9,
        lHenry: 1e-3,
      },
      sampleRate,
    );
    expect(design.qFactor!).toBeCloseTo(Math.SQRT1_2, 4);
    const resp = sosFrequencyResponseDb(
      design.sections,
      new Float64Array([0, design.fcHz]),
      sampleRate,
    );
    expect(Math.abs(resp[0])).toBeLessThan(0.02);
    expect(Math.abs(resp[1] - -3.01)).toBeLessThan(0.15);
  });

  it('auto-suggests stable physical components for all topologies at 20 MHz', () => {
    const topos = ['rc-lp', 'rc-hp', 'rlc-lp', 'rlc-bp', 'rlc-bs', 'sallen-key-lp'] as const;
    for (const topo of topos) {
      const params = suggestAnalogParams(topo, 20_000_000);
      const design = designAnalogCircuit(params, 20_000_000);
      expect(design.fcHz).toBeCloseTo(2_000_000, -3);

      const impulse = new Float64Array(512);
      impulse[0] = 1;
      const out = applySos(impulse, design.sections);
      expect(Number.isFinite(out[out.length - 1])).toBe(true);
    }
  });
});
