import type { DspRequest, DspResponse, FilterDesignResult } from '../types/signal';
import { designAnalogCircuit } from './analog';
import { computeSpectrum } from './fft';
import { applyFir, designFir, firFrequencyResponseDb } from './fir';
import { applySos, designButterworthSos, sosFrequencyResponseDb } from './iir';
import { computeMetrics } from './metrics';
import { applySpiceCircuit, parseSpiceNetlist, spiceFrequencyResponseDb } from './spice';
import { alignWithTrigger } from './trigger';

export function designActiveFilter(
  filter: DspRequest['filter'],
  sampleRate: number,
): FilterDesignResult {
  if (filter.family === 'spice') {
    try {
      const parsed = parseSpiceNetlist(filter.spice.netlist);
      const inNode = parsed.nodes.includes(filter.spice.inputNode)
        ? filter.spice.inputNode
        : parsed.defaultInputNode;
      const outNode = parsed.nodes.includes(filter.spice.outputNode)
        ? filter.spice.outputNode
        : parsed.defaultOutputNode;
      return {
        family: 'spice',
        mode: filter.mode,
        order: parsed.counts.c + parsed.counts.l,
        sampleRate,
        cutoffLowHz: 0,
        cutoffHighHz: sampleRate / 2,
        title: parsed.title,
        netlist: filter.spice.netlist,
        inputNode: inNode,
        outputNode: outNode,
        nodeCount: parsed.nodes.length,
        elementCount: parsed.elements.length,
        error: null,
      };
    } catch (err) {
      return {
        family: 'spice',
        mode: filter.mode,
        order: 0,
        sampleRate,
        cutoffLowHz: 0,
        cutoffHighHz: sampleRate / 2,
        title: 'Invalid SPICE Netlist',
        netlist: filter.spice.netlist,
        inputNode: filter.spice.inputNode,
        outputNode: filter.spice.outputNode,
        nodeCount: 0,
        elementCount: 0,
        error: err instanceof Error ? err.message : 'Failed to parse SPICE netlist',
      };
    }
  }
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
  const { id, samples, sampleRate, fft, filter, trigger } = req;

  const rawSpec = computeSpectrum(samples, sampleRate, {
    size: fft.size,
    window: fft.window,
  });
  const rawMetrics = computeMetrics(samples, rawSpec.peaks, rawSpec.magLinear);

  if (!filter.enabled) {
    const aligned = trigger
      ? alignWithTrigger(samples, null, trigger, sampleRate, rawMetrics.dominantFreqHz)
      : null;
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      id,
      sampleRate,
      rawSamples: aligned ? aligned.rawAligned : samples,
      filteredSamples: null,
      triggerStatus: aligned ? aligned.status : null,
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

  if (design.family === 'spice') {
    if (design.error) {
      const aligned = trigger
        ? alignWithTrigger(samples, null, trigger, sampleRate, rawMetrics.dominantFreqHz)
        : null;
      const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return {
        id,
        sampleRate,
        rawSamples: aligned ? aligned.rawAligned : samples,
        filteredSamples: null,
        triggerStatus: aligned ? aligned.status : null,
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
        design,
        computeMs: t1 - t0,
      };
    }
    const parsed = parseSpiceNetlist(design.netlist);
    filteredSamples = applySpiceCircuit(
      parsed,
      samples,
      sampleRate,
      design.inputNode,
      design.outputNode,
    );
    filterResponseDb = spiceFrequencyResponseDb(
      parsed,
      rawSpec.freqs,
      design.inputNode,
      design.outputNode,
    );
  } else if (design.family === 'fir') {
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

  const aligned = trigger
    ? alignWithTrigger(
        samples,
        filteredSamples,
        trigger,
        sampleRate,
        filteredMetrics.dominantFreqHz || rawMetrics.dominantFreqHz,
      )
    : null;
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    id,
    sampleRate,
    rawSamples: aligned ? aligned.rawAligned : samples,
    filteredSamples: aligned ? aligned.filteredAligned : filteredSamples,
    triggerStatus: aligned ? aligned.status : null,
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
