import { describe, expect, it } from 'vitest';
import {
  applySpiceCircuit,
  parseSpiceNetlist,
  parseSpiceValue,
  SPICE_TEMPLATES,
  spiceFrequencyResponseDb,
} from '../../src/dsp/spice';
import { computeSpectrum } from '../../src/dsp/fft';

describe('SPICE netlist parser and MNA linear circuit solver', () => {
  it('stamps DC bias sources in transient analysis and shorts them in the transfer sweep', () => {
    const circuit = parseSpiceNetlist(
      'Vin in 0 AC 1\nVbias bias 0 DC 2\nR1 in out 1k\nR2 out bias 1k',
    );
    const samples = applySpiceCircuit(circuit, Float64Array.of(0, 1), 10_000);
    expect(samples[0]).toBeCloseTo(1);
    expect(samples[1]).toBeCloseTo(1.5);
    expect(spiceFrequencyResponseDb(circuit, Float64Array.of(1000))[0]).toBeCloseTo(-6.02);
  });

  it('retains a narrow notch at a frequency on a dense FFT grid', () => {
    const capacitance = 1 / ((2 * Math.PI * 55) ** 2 * 10);
    const circuit = parseSpiceNetlist(
      `Vin in 0 AC 1\nR1 in out 100\nL1 out x 10\nC1 x 0 ${capacitance}`,
    );
    const grid = Float64Array.from({ length: 1025 }, (_, i) => i * 5);
    expect(spiceFrequencyResponseDb(circuit, grid)[11]).toBeLessThan(-100);
  });

  it('parses SPICE engineering suffixes accurately', () => {
    expect(parseSpiceValue('10k')).toBeCloseTo(1e4, 6);
    expect(parseSpiceValue('4.7u')).toBeCloseTo(4.7e-6, 12);
    expect(parseSpiceValue('100p')).toBeCloseTo(1e-10, 15);
    expect(parseSpiceValue('2.2meg')).toBeCloseTo(2.2e6, 2);
    expect(parseSpiceValue('33n')).toBeCloseTo(3.3e-8, 13);
  });

  it('solves 1st-order RC lowpass AC & transient with exact -3.01 dB cutoff', () => {
    const netlist = `
      * Simple RC Lowpass
      Vin in 0 AC 1
      R1 in out 1k
      C1 out 0 100n
      .end
    `;
    const circuit = parseSpiceNetlist(netlist);
    expect(circuit.defaultInputNode).toBe('in');
    expect(circuit.defaultOutputNode).toBe('out');

    const fc = 1 / (2 * Math.PI * 1000 * 100e-9);
    const resp = spiceFrequencyResponseDb(circuit, new Float64Array([0, fc, fc * 10]));
    expect(resp[0]).toBeCloseTo(0, 2);
    expect(Math.abs(resp[1] - -3.01)).toBeLessThan(0.05);
    expect(resp[2]).toBeLessThan(-19.5);

    // Transient verification at fs = 100 kHz
    const fs = 100_000;
    const raw = new Float64Array(4096);
    for (let i = 0; i < raw.length; i++) {
      raw[i] =
        Math.sin((2 * Math.PI * 150 * i) / fs) + Math.sin((2 * Math.PI * 15000 * i) / fs);
    }
    const filtered = applySpiceCircuit(circuit, raw, fs);
    const spec = computeSpectrum(filtered.subarray(512), fs, { size: 2048, window: 'hann' });
    const bin15000 = Math.round((15000 * 2048) / fs);
    expect(Math.abs(spec.peaks[0].freqHz - 150)).toBeLessThan(30);
    expect(spec.magDb[bin15000]).toBeLessThan(-18);
  });

  it('solves Twin-T 50 Hz notch and Op-Amp Sallen-Key built-in templates cleanly', () => {
    const twinT = parseSpiceNetlist(SPICE_TEMPLATES.find((t) => t.id === 'twin-t-50hz')!.netlist);
    const twinResp = spiceFrequencyResponseDb(twinT, new Float64Array([0, 50, 500, 2500]));
    expect(Math.abs(twinResp[0])).toBeLessThan(0.2);
    expect(twinResp[1]).toBeLessThan(-45);
    // Passive Twin-T (Q = 0.25) has theoretical gain -0.66 dB at 10*f0 and ~0 dB at 50*f0
    expect(Math.abs(twinResp[2] - -0.66)).toBeLessThan(0.1);
    expect(Math.abs(twinResp[3])).toBeLessThan(0.1);

    const sallen = parseSpiceNetlist(
      SPICE_TEMPLATES.find((t) => t.id === 'opamp-sallen-key')!.netlist,
    );
    const sallenResp = spiceFrequencyResponseDb(sallen, new Float64Array([0, 1000, 10000]));
    expect(Math.abs(sallenResp[0])).toBeLessThan(0.05);
    expect(Math.abs(sallenResp[1] - -3.01)).toBeLessThan(0.15);
    expect(sallenResp[2]).toBeLessThan(-38);
  });

  it('simulates 3rd-order 2 MHz RF LC Pi lowpass in time and frequency domains', () => {
    const lcPi = parseSpiceNetlist(SPICE_TEMPLATES.find((t) => t.id === 'lc-pi-2mhz')!.netlist);
    const resp = spiceFrequencyResponseDb(lcPi, new Float64Array([0, 2_000_000, 8_000_000]));
    // 50 Ohm source + 50 Ohm load divider = -6.02 dB passband insertion loss
    expect(Math.abs(resp[0] - -6.02)).toBeLessThan(0.05);
    expect(Math.abs(resp[1] - -9.03)).toBeLessThan(0.25);
    expect(resp[2]).toBeLessThan(-40);

    const impulse = new Float64Array(512);
    impulse[0] = 1;
    const out = applySpiceCircuit(lcPi, impulse, 20_000_000);
    for (let i = 0; i < out.length; i++) {
      expect(Number.isFinite(out[i])).toBe(true);
    }
  });
});
