import type { DspRequest, DspResponse, FilterDesignResult } from '../types/signal';
import { designAnalogCircuit } from './analog';
import { computeSpectrum } from './fft';
import { applyFir, designFir, firFrequencyResponseDb } from './fir';
import { applySos, designButterworthSos, sosFrequencyResponseDb } from './iir';
import { computeMetrics } from './metrics';

export function designActiveFilter(
  filter: DspRequest['filter'],
  sampleRate: number,
): FilterDesignResult {
  if (filter.family === 'analog') {
    return designAnalogCircuit(filter.analog, sampleRate);
  }
  if (filter.family === 'fir') {
    return designFir({
      mode: filter.mode,
      order: filter.order,
      cutoffLowHz: filter.cutoffLowHz,
      cutoffHighHz: filter.cutoffHighHz,
      window: filter.window,
      sampleRate,
    });
  }

  return designButterworthSos({
    mode: filter.mode,
    order: filter.order,
    cutoffLowHz: filter.cutoffLowHz,
    cutoffHighHz: filter.cutoffHighHz,
    sampleRate,
  });
}

export function processFrame(req: DspRequest): DspResponse {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { id, samples, sampleRate, fft, filter } = req;

  const rawSpec = computeSpectrum(samples, sampleRate, {
    size: fft.size,
    window: fft.window,
  });
  const rawMetrics = computeMetrics(samples, rawSpec.peaks, rawSpec.magLinear);

  if (!filter.enabled) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      id,
      sampleRate,
      rawSamples: samples,
      filteredSamples: null,
      freqs: rawSpec.freqs,
      rawMagDb: rawSpec.magDb,
      rawMagLinear: rawSpec.magLinear,
      filteredMagDb: null,
      filteredMagLinear: null,
      filterResponseDb: null,
      rawPeaks: rawSpec.peaks,
      filteredPeaks: null,
      rawMetrics,
      filteredMetrics: null,
      design: null,
      computeMs: t1 - t0,
    };
  }

  const design = designActiveFilter(filter, sampleRate);
  let filteredSamples: Float64Array;
  let filterResponseDb: Float64Array;

  if (design.family === 'fir') {
    filteredSamples = applyFir(samples, design.taps);
    filterResponseDb = firFrequencyResponseDb(design.taps, rawSpec.freqs, sampleRate);
  } else {
    filteredSamples = applySos(samples, design.sections);
    filterResponseDb = sosFrequencyResponseDb(design.sections, rawSpec.freqs, sampleRate);
  }

  const filteredSpec = computeSpectrum(filteredSamples, sampleRate, {
    size: fft.size,
    window: fft.window,
  });
  const filteredMetrics = computeMetrics(
    filteredSamples,
    filteredSpec.peaks,
    filteredSpec.magLinear,
  );

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    id,
    sampleRate,
    rawSamples: samples,
    filteredSamples,
    freqs: rawSpec.freqs,
    rawMagDb: rawSpec.magDb,
    rawMagLinear: rawSpec.magLinear,
    filteredMagDb: filteredSpec.magDb,
    filteredMagLinear: filteredSpec.magLinear,
    filterResponseDb,
    rawPeaks: rawSpec.peaks,
    filteredPeaks: filteredSpec.peaks,
    rawMetrics,
    filteredMetrics,
    design,
    computeMs: t1 - t0,
  };
}
