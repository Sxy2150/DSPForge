import { describe, expect, it } from 'vitest';
import { computeMetrics } from '../../src/dsp/metrics';
import { processFrame } from '../../src/dsp/pipeline';
import { generateFilterCode } from '../../src/dsp/codegen';
import { designFir } from '../../src/dsp/fir';
import { designButterworthSos } from '../../src/dsp/iir';
import { designAnalogCircuit, suggestAnalogParams } from '../../src/dsp/analog';
import { SPICE_TEMPLATES } from '../../src/dsp/spice';
import type { DspRequest } from '../../src/types/signal';

describe('Signal metrics & DSP pipeline', () => {
  it('computes accurate DC, Vpp, and RMS on sine + DC offset', () => {
    const fs = 10000;
    const N = 4000;
    const samples = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      samples[i] = 0.5 + 2.0 * Math.sin((2 * Math.PI * 100 * i) / fs);
    }
    const metrics = computeMetrics(samples, [{ bin: 40, freqHz: 100, magDb: 6, magLinear: 2.0 }], null);
    expect(metrics.dc).toBeCloseTo(0.5, 3);
    expect(metrics.vpp).toBeCloseTo(4.0, 2);
    expect(metrics.rms).toBeCloseTo(Math.sqrt(0.25 + 2.0), 3);
    expect(metrics.dominantFreqHz).toBeCloseTo(100, 1);
  });

  it('runs end-to-end pipeline with filter enabled and bypassed', () => {
    const fs = 10000;
    const samples = new Float64Array(2048);
    for (let i = 0; i < samples.length; i++) {
      samples[i] =
        Math.sin((2 * Math.PI * 120 * i) / fs) + 0.6 * Math.sin((2 * Math.PI * 2400 * i) / fs);
    }

    const bypassed = processFrame({
      id: 1,
      samples,
      sampleRate: fs,
      fft: { size: 1024, window: 'hann', scale: 'db', showPeaks: true, showFilterResponse: true },
      filter: {
        enabled: false,
        family: 'iir',
        mode: 'lowpass',
        order: 4,
        cutoffLowHz: 500,
        cutoffHighHz: 1500,
        window: 'hamming',
        analog: suggestAnalogParams('rc-lp', fs),
        spice: { netlist: SPICE_TEMPLATES[0].netlist, inputNode: 'in', outputNode: 'out' },
      },
    });
    expect(bypassed.filteredSamples).toBeNull();
    expect(bypassed.design).toBeNull();
    expect(bypassed.rawPeaks.length).toBeGreaterThanOrEqual(2);

    const activeRequest: DspRequest = {
      id: 2,
      samples,
      sampleRate: fs,
      fft: { size: 1024, window: 'hann', scale: 'db', showPeaks: true, showFilterResponse: true },
      filter: {
        enabled: true,
        family: 'iir',
        mode: 'lowpass',
        order: 4,
        cutoffLowHz: 500,
        cutoffHighHz: 1500,
        window: 'hamming',
        analog: suggestAnalogParams('rc-lp', fs),
        spice: { netlist: SPICE_TEMPLATES[0].netlist, inputNode: 'in', outputNode: 'out' },
      },
    };
    const active = processFrame(activeRequest);
    expect(active.filteredSamples).not.toBeNull();
    expect(active.filterResponseDb?.length).toBe(active.freqs.length);
    expect(active.design?.family).toBe('iir');

    const invalid = processFrame({
      ...activeRequest,
      filter: {
        ...activeRequest.filter,
        family: 'spice',
        spice: {
          ...activeRequest.filter.spice,
          netlist: 'Vin in 0 AC 1\nE1 out 0 in 0 1\nE2 out 0 in 0 2',
        },
      },
    });
    expect(invalid.rawSamples).toBe(samples);
    expect(invalid.filteredSamples).toBeNull();
    expect(invalid.design).toMatchObject({ error: 'SPICE circuit has no unique transient solution.' });
    expect(active.filteredMetrics).not.toBeNull();
  });
});

describe('Filter production code generator', () => {
  const iirDesign = designButterworthSos({
    mode: 'lowpass',
    order: 4,
    cutoffLowHz: 500,
    cutoffHighHz: 1500,
    sampleRate: 10000,
  });

  const firDesign = designFir({
    mode: 'lowpass',
    order: 16,
    cutoffLowHz: 500,
    cutoffHighHz: 1500,
    window: 'hamming',
    sampleRate: 10000,
  });

  it('generates standalone Pure C99 code for IIR and FIR', () => {
    const cIir = generateFilterCode(iirDesign, 'c');
    expect(cIir.filename).toBe('dspforge_iir_filter.h');
    expect(cIir.code).toContain('#define DSPFORGE_SAMPLE_RATE 10000');
    expect(cIir.code).toContain('#define DSPFORGE_NUM_STAGES 2');
    expect(cIir.code).toContain('dspforge_filter_step');

    const cFir = generateFilterCode(firDesign, 'c');
    expect(cFir.filename).toBe('dspforge_fir_filter.h');
    expect(cFir.code).toContain('#define DSPFORGE_NUM_TAPS 17');
    expect(cFir.code).toContain('dspforge_filter_step');
  });

  it('generates STM32 CMSIS-DSP code with negated a1/a2 for IIR and reversed taps for FIR', () => {
    const cmsisIir = generateFilterCode(iirDesign, 'cmsis');
    expect(cmsisIir.code).toContain('arm_biquad_cascade_df2T_f32');
    // CMSIS-DSP requires {b0, b1, b2, -a1, -a2}
    const negatedA1 = (-iirDesign.sections[0].a1).toExponential(16);
    expect(cmsisIir.code).toContain(negatedA1);

    const cmsisFir = generateFilterCode(firDesign, 'cmsis');
    expect(cmsisFir.code).toContain('arm_fir_f32');
    const initializer = cmsisFir.code.match(/dspforge_fir_coeffs\[.*?\] = \{([^}]+)\}/)?.[1];
    const taps = initializer?.trim().split(/,\s*/).map((literal) => Number(literal.slice(0, -1)));
    expect(taps).toEqual(Array.from(firDesign.taps).reverse());
    expect(cmsisFir.code).toContain('blockSize < DSPFORGE_BLOCK_SIZE ? blockSize : DSPFORGE_BLOCK_SIZE');
    expect(cmsisFir.code).toContain('arm_fir_f32(&dspforge_fir_inst, src, dst, count)');
    expect(cmsisFir.code).toContain('DSPFORGE_SCRATCH_SIZE');
  });

  it('preserves tiny nonzero RC coefficients in C and CMSIS exports', () => {
    const fs = 100_000_000;
    const params = { ...suggestAnalogParams('rc-lp', fs), rOhm: 1_000_000, cFarad: 1e-6 };
    const design = designAnalogCircuit(params, fs);
    const value = design.sections[0].b0.toExponential(16);
    const standalone = generateFilterCode(design, 'c').code;
    expect(standalone).toContain(`${value},`);
    expect(standalone).toContain('double z1');
    const cmsis = generateFilterCode(design, 'cmsis').code;
    expect(cmsis).toContain(`${value}f`);
    expect(cmsis).toContain('float32 pole rounding loses stability');
  });

  it('generates runnable Python and MATLAB snippets', () => {
    const pyIir = generateFilterCode(iirDesign, 'python');
    expect(pyIir.filename).toBe('dspforge_iir_filter.py');
    expect(pyIir.code).toContain('sosfilt');
    expect(pyIir.code).toContain('scipy.signal');

    const pyFir = generateFilterCode(firDesign, 'python');
    expect(pyFir.code).toContain('lfilter');

    const matIir = generateFilterCode(iirDesign, 'matlab');
    expect(matIir.filename).toBe('dspforge_iir_filter.m');
    expect(matIir.code).toContain('sosfilt');
    expect(matIir.code).toContain('freqz');

    const matFir = generateFilterCode(firDesign, 'matlab');
    expect(matFir.code).toContain('filter(b, 1, x)');
  });
});
