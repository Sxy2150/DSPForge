import { compileFormula, type CompiledFormula } from './formula';

export type WaveformType = 'sine' | 'square' | 'triangle' | 'sawtooth' | 'pulse' | 'sinc';
export type ModulationMode = 'components' | 'am' | 'fm' | 'chirp' | 'formula';
export type OutputLoadMode = 'highz' | '50ohm';

export interface SignalComponent {
  id: string;
  enabled: boolean;
  wave: WaveformType;
  freqHz: number;
  ampPeak: number;
  phaseDeg: number;
  duty: number; // 0.05 - 0.95 for square & pulse
}

export interface GeneratorConfig {
  outputEnabled: boolean;
  outputLoad: OutputLoadMode;
  sampleRate: number;
  numSamples: number;
  mode: ModulationMode;
  // Multi-component arbitrary stack
  components: SignalComponent[];
  // AM / FM carrier modulation
  carrierFreqHz: number;
  carrierAmp: number;
  modFreqHz: number;
  amDepth: number; // 0 - 1.0
  fmDeviationHz: number;
  // Linear chirp sweep
  chirpStartHz: number;
  chirpEndHz: number;
  // Custom math formula
  formulaExpr: string;
  // Burst / Gated mode
  burstEnabled: boolean;
  burstDuty: number; // fraction of window ON (0.1 - 0.9)
  // Impairments & bias
  dcOffset: number;
  noiseAmp: number;
  hum50Hz: boolean;
  humAmp: number;
}

export interface GeneratorPreset {
  id: string;
  labelEn: string;
  labelZh: string;
  recommendedFilter?: {
    enabled: boolean;
    mode: 'lowpass' | 'highpass' | 'bandpass' | 'bandstop';
    cutoffLowHz: number;
    cutoffHighHz: number;
  };
  config: GeneratorConfig;
}

export const SAMPLE_RATE_OPTIONS = [
  1_000,
  2_000,
  10_000,
  48_000,
  100_000,
  500_000,
  1_000_000,
  10_000_000,
  20_000_000,
  50_000_000,
  100_000_000,
] as const;

export const FORMULA_EXAMPLES = [
  {
    labelEn: 'Damped Ringing (1.2 kHz)',
    labelZh: '指数衰减振荡 (1.2 kHz)',
    expr: 'exp(-18*t) * sin(2*pi*1200*t)',
  },
  {
    labelEn: 'AM Sideband Beat (1.5 MHz)',
    labelZh: '射频包络拍频 (1.5 MHz)',
    expr: 'sin(2*pi*1.5e6*t) * (0.5 + 0.5*cos(2*pi*120e3*t))',
  },
  {
    labelEn: 'Odd Harmonics (1st + 3rd + 5th)',
    labelZh: '奇次谐波合成 (基波+3次+5次)',
    expr: 'sin(2*pi*300*t) + 0.33*sin(2*pi*900*t) + 0.2*sin(2*pi*1500*t)',
  },
] as const;

export const DEFAULT_GENERATOR_CONFIG: GeneratorConfig = {
  outputEnabled: true,
  outputLoad: 'highz',
  sampleRate: 10_000,
  numSamples: 4096,
  mode: 'components',
  components: [
    { id: 'c1', enabled: true, wave: 'sine', freqHz: 120, ampPeak: 1.0, phaseDeg: 0, duty: 0.5 },
    { id: 'c2', enabled: true, wave: 'sine', freqHz: 1850, ampPeak: 0.45, phaseDeg: 0, duty: 0.5 },
  ],
  carrierFreqHz: 2_000_000,
  carrierAmp: 1.0,
  modFreqHz: 150_000,
  amDepth: 0.75,
  fmDeviationHz: 350_000,
  chirpStartHz: 200_000,
  chirpEndHz: 4_000_000,
  formulaExpr: 'exp(-18*t) * sin(2*pi*1200*t)',
  burstEnabled: false,
  burstDuty: 0.4,
  dcOffset: 0,
  noiseAmp: 0.25,
  hum50Hz: false,
  humAmp: 0.5,
};

export const GENERATOR_PRESETS: GeneratorPreset[] = [
  {
    id: 'noisy-dual',
    labelEn: 'Audio Dual-Tone (120 + 1850 Hz)',
    labelZh: '基础含噪双音 (120 + 1850 Hz)',
    recommendedFilter: { enabled: true, mode: 'lowpass', cutoffLowHz: 500, cutoffHighHz: 1500 },
    config: DEFAULT_GENERATOR_CONFIG,
  },
  {
    id: 'hf-dual-mhz',
    labelEn: 'HF Multi-Tone (1.2 + 4.5 MHz @ 20 MHz)',
    labelZh: '高频双音干扰 (1.2 + 4.5 MHz @ 20M)',
    recommendedFilter: {
      enabled: true,
      mode: 'lowpass',
      cutoffLowHz: 2_200_000,
      cutoffHighHz: 5_000_000,
    },
    config: {
      ...DEFAULT_GENERATOR_CONFIG,
      sampleRate: 20_000_000,
      mode: 'components',
      components: [
        { id: 'c1', enabled: true, wave: 'sine', freqHz: 1_200_000, ampPeak: 1.0, phaseDeg: 0, duty: 0.5 },
        { id: 'c2', enabled: true, wave: 'sine', freqHz: 4_500_000, ampPeak: 0.55, phaseDeg: 0, duty: 0.5 },
      ],
      noiseAmp: 0.2,
    },
  },
  {
    id: 'hf-am',
    labelEn: 'RF AM Carrier (2 MHz / 150 kHz @ 20 MHz)',
    labelZh: '高频 AM 调幅载波 (2 MHz 载波)',
    recommendedFilter: {
      enabled: true,
      mode: 'bandpass',
      cutoffLowHz: 1_500_000,
      cutoffHighHz: 2_500_000,
    },
    config: {
      ...DEFAULT_GENERATOR_CONFIG,
      sampleRate: 20_000_000,
      mode: 'am',
      carrierFreqHz: 2_000_000,
      carrierAmp: 1.0,
      modFreqHz: 150_000,
      amDepth: 0.8,
      noiseAmp: 0.12,
    },
  },
  {
    id: 'hf-fm',
    labelEn: 'RF FM Signal (3 MHz ± 400 kHz @ 20 MHz)',
    labelZh: '高频 FM 调频信号 (3 MHz 载波)',
    recommendedFilter: {
      enabled: false,
      mode: 'bandpass',
      cutoffLowHz: 2_000_000,
      cutoffHighHz: 4_000_000,
    },
    config: {
      ...DEFAULT_GENERATOR_CONFIG,
      sampleRate: 20_000_000,
      mode: 'fm',
      carrierFreqHz: 3_000_000,
      carrierAmp: 1.0,
      modFreqHz: 120_000,
      fmDeviationHz: 400_000,
      noiseAmp: 0.08,
    },
  },
  {
    id: 'hf-square',
    labelEn: 'HF Square Harmonics (500 kHz @ 10 MHz)',
    labelZh: '高频方波谐波 (500 kHz @ 10M)',
    recommendedFilter: {
      enabled: true,
      mode: 'lowpass',
      cutoffLowHz: 800_000,
      cutoffHighHz: 2_000_000,
    },
    config: {
      ...DEFAULT_GENERATOR_CONFIG,
      sampleRate: 10_000_000,
      mode: 'components',
      components: [
        { id: 'c1', enabled: true, wave: 'square', freqHz: 500_000, ampPeak: 1.0, phaseDeg: 0, duty: 0.5 },
      ],
      noiseAmp: 0.05,
    },
  },
  {
    id: 'custom-formula-damped',
    labelEn: 'Custom Formula: Damped Sine (1.2 kHz)',
    labelZh: '自定义公式：指数衰减振荡 (1.2 kHz)',
    recommendedFilter: { enabled: false, mode: 'lowpass', cutoffLowHz: 2000, cutoffHighHz: 3000 },
    config: {
      ...DEFAULT_GENERATOR_CONFIG,
      sampleRate: 10_000,
      mode: 'formula',
      formulaExpr: 'exp(-18*t) * sin(2*pi*1200*t)',
      noiseAmp: 0.03,
    },
  },
  {
    id: 'hf-chirp',
    labelEn: 'HF Linear Chirp (0.2 → 4 MHz @ 10 MHz)',
    labelZh: '高频线性扫频 (0.2 → 4 MHz)',
    recommendedFilter: {
      enabled: true,
      mode: 'bandpass',
      cutoffLowHz: 1_000_000,
      cutoffHighHz: 2_500_000,
    },
    config: {
      ...DEFAULT_GENERATOR_CONFIG,
      sampleRate: 10_000_000,
      mode: 'chirp',
      chirpStartHz: 200_000,
      chirpEndHz: 4_000_000,
      noiseAmp: 0.06,
    },
  },
];

let cachedFormulaExpr = '';
let cachedFormulaFn: CompiledFormula | null = null;

function getFormulaFn(expr: string): CompiledFormula | null {
  if (expr === cachedFormulaExpr) return cachedFormulaFn;
  try {
    cachedFormulaFn = compileFormula(expr);
    cachedFormulaExpr = expr;
  } catch {
    cachedFormulaFn = null;
    cachedFormulaExpr = expr;
  }
  return cachedFormulaFn;
}

export function validateFormula(expr: string): string | null {
  try {
    compileFormula(expr);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Invalid formula';
  }
}

function nextNoise(state: { seed: number }): number {
  let x = state.seed | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.seed = x;
  return ((x >>> 0) / 0xffffffff) * 2 - 1;
}

function evalWave(type: WaveformType, cycles: number, duty = 0.5): number {
  const frac = ((cycles % 1) + 1) % 1;
  switch (type) {
    case 'sine':
      return Math.sin(2 * Math.PI * frac);
    case 'square':
      return frac < duty ? 1 : -1;
    case 'triangle':
      return frac < 0.25 ? 4 * frac : frac < 0.75 ? 2 - 4 * frac : 4 * frac - 4;
    case 'sawtooth':
      return 2 * frac - 1;
    case 'pulse':
      return frac < Math.max(0.02, Math.min(0.95, duty)) ? 1 : 0;
    case 'sinc': {
      const centered = (frac - 0.5) * 10;
      const x = Math.PI * centered;
      return Math.abs(x) < 1e-12 ? 1 : Math.sin(x) / x;
    }
  }
}

export function generateSignalFrame(config: GeneratorConfig, timeOffsetSec: number): Float64Array {
  const n = Math.max(64, Math.min(65536, Math.round(config.numSamples)));
  const out = new Float64Array(n);
  if (!config.outputEnabled) {
    return out;
  }

  const fs = Math.max(10, config.sampleRate);
  const durationSec = n / fs;
  const animOffsetSec = (timeOffsetSec * durationSec) / 0.4;
  const loadScale = config.outputLoad === '50ohm' ? 0.5 : 1.0;
  const rng = { seed: (Math.floor(timeOffsetSec * 10000) ^ 0x9e3779b9) || 123456789 };
  const formulaFn = config.mode === 'formula' ? getFormulaFn(config.formulaExpr) : null;
  const burstCutoffIdx = Math.floor(n * Math.max(0.05, Math.min(0.95, config.burstDuty)));

  for (let i = 0; i < n; i++) {
    const tLocal = i / fs;
    const t = config.mode === 'formula' ? tLocal : animOffsetSec + tLocal;
    const inBurst = !config.burstEnabled || i < burstCutoffIdx;
    let v = 0;

    if (inBurst) {
      if (config.mode === 'formula') {
        v += formulaFn ? formulaFn(tLocal, i, fs) : 0;
      } else if (config.mode === 'chirp') {
        const f0 = config.chirpStartHz;
        const f1 = config.chirpEndHz;
        const k = (f1 - f0) / Math.max(durationSec, 1e-12);
        const tWrapped = ((t % durationSec) + durationSec) % durationSec;
        v += Math.sin(2 * Math.PI * (f0 * tWrapped + 0.5 * k * tWrapped * tWrapped));
      } else if (config.mode === 'am') {
        const mod = Math.sin(2 * Math.PI * config.modFreqHz * t);
        const env = 1 + config.amDepth * mod;
        v += config.carrierAmp * env * Math.sin(2 * Math.PI * config.carrierFreqHz * t);
      } else if (config.mode === 'fm') {
        const beta = config.modFreqHz > 1e-6 ? config.fmDeviationHz / config.modFreqHz : 0;
        const instPhase =
          2 * Math.PI * config.carrierFreqHz * t +
          beta * Math.sin(2 * Math.PI * config.modFreqHz * t);
        v += config.carrierAmp * Math.sin(instPhase);
      } else {
        for (let c = 0; c < config.components.length; c++) {
          const comp = config.components[c];
          if (!comp.enabled || comp.ampPeak <= 0) continue;
          const phaseCycles = (comp.phaseDeg || 0) / 360;
          v += comp.ampPeak * evalWave(comp.wave, comp.freqHz * t + phaseCycles, comp.duty);
        }
      }
    }

    if (config.hum50Hz) {
      v += config.humAmp * Math.sin(2 * Math.PI * 50 * t);
    }

    if (config.noiseAmp > 0) {
      const nSample = 0.5 * (nextNoise(rng) + nextNoise(rng));
      v += config.noiseAmp * nSample;
    }

    v += config.dcOffset || 0;
    out[i] = v * loadScale;
  }

  return out;
}
