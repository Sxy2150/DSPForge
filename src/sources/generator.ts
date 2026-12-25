export type WaveformType = 'sine' | 'square' | 'triangle' | 'sawtooth';
export type ModulationMode = 'tones' | 'am' | 'fm' | 'chirp';

export interface GeneratorConfig {
  sampleRate: number;
  numSamples: number;
  mode: ModulationMode;
  // Dual-tone / multi-waveform mode
  tone1Wave: WaveformType;
  tone1FreqHz: number;
  tone1Amp: number;
  tone1Duty: number; // 0.1 - 0.9 for square
  tone1PhaseDeg: number;
  tone2Wave: WaveformType;
  tone2FreqHz: number;
  tone2Amp: number;
  // AM / FM carrier modulation
  carrierFreqHz: number;
  carrierAmp: number;
  modFreqHz: number;
  amDepth: number; // 0 - 1.0
  fmDeviationHz: number;
  // Linear chirp sweep
  chirpStartHz: number;
  chirpEndHz: number;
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

export const DEFAULT_GENERATOR_CONFIG: GeneratorConfig = {
  sampleRate: 10_000,
  numSamples: 4096,
  mode: 'tones',
  tone1Wave: 'sine',
  tone1FreqHz: 120,
  tone1Amp: 1.0,
  tone1Duty: 0.5,
  tone1PhaseDeg: 0,
  tone2Wave: 'sine',
  tone2FreqHz: 1850,
  tone2Amp: 0.45,
  carrierFreqHz: 2_000_000,
  carrierAmp: 1.0,
  modFreqHz: 150_000,
  amDepth: 0.7,
  fmDeviationHz: 350_000,
  chirpStartHz: 200_000,
  chirpEndHz: 4_000_000,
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
    labelEn: 'HF Dual-Tone (1.2 + 4.5 MHz @ 20 MHz)',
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
      mode: 'tones',
      tone1Wave: 'sine',
      tone1FreqHz: 1_200_000,
      tone1Amp: 1.0,
      tone2Wave: 'sine',
      tone2FreqHz: 4_500_000,
      tone2Amp: 0.55,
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
      mode: 'tones',
      tone1Wave: 'square',
      tone1FreqHz: 500_000,
      tone1Amp: 1.0,
      tone1Duty: 0.5,
      tone2Amp: 0,
      noiseAmp: 0.05,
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
  }
}

export function generateSignalFrame(config: GeneratorConfig, timeOffsetSec: number): Float64Array {
  const n = Math.max(64, Math.min(65536, Math.round(config.numSamples)));
  const fs = Math.max(10, config.sampleRate);
  const out = new Float64Array(n);
  const durationSec = n / fs;
  // Scale phase animation speed gracefully across Hz -> MHz so waveforms animate smoothly
  const animOffsetSec = (timeOffsetSec * durationSec) / 0.4;
  const rng = { seed: (Math.floor(timeOffsetSec * 10000) ^ 0x9e3779b9) || 123456789 };
  const phaseCycles = (config.tone1PhaseDeg || 0) / 360;

  for (let i = 0; i < n; i++) {
    const tLocal = i / fs;
    const t = animOffsetSec + tLocal;
    let v = config.dcOffset || 0;

    if (config.mode === 'chirp') {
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
        2 * Math.PI * config.carrierFreqHz * t + beta * Math.sin(2 * Math.PI * config.modFreqHz * t);
      v += config.carrierAmp * Math.sin(instPhase);
    } else {
      if (config.tone1Amp > 0) {
        v +=
          config.tone1Amp *
          evalWave(config.tone1Wave, config.tone1FreqHz * t + phaseCycles, config.tone1Duty);
      }
      if (config.tone2Amp > 0) {
        v += config.tone2Amp * evalWave(config.tone2Wave, config.tone2FreqHz * t, 0.5);
      }
    }

    if (config.hum50Hz) {
      v += config.humAmp * Math.sin(2 * Math.PI * 50 * t);
    }

    if (config.noiseAmp > 0) {
      const nSample = 0.5 * (nextNoise(rng) + nextNoise(rng));
      v += config.noiseAmp * nSample;
    }

    out[i] = v;
  }

  return out;
}
