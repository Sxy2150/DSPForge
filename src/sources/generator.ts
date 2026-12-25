export interface GeneratorConfig {
  sampleRate: number;
  numSamples: number;
  tone1FreqHz: number;
  tone1Amp: number;
  tone2FreqHz: number;
  tone2Amp: number;
  noiseAmp: number;
  hum50Hz: boolean;
  humAmp: number;
  chirpEnabled: boolean;
  chirpStartHz: number;
  chirpEndHz: number;
}

export interface GeneratorPreset {
  id: string;
  labelEn: string;
  labelZh: string;
  config: GeneratorConfig;
}

export const DEFAULT_GENERATOR_CONFIG: GeneratorConfig = {
  sampleRate: 10000,
  numSamples: 4096,
  tone1FreqHz: 120,
  tone1Amp: 1.0,
  tone2FreqHz: 1850,
  tone2Amp: 0.45,
  noiseAmp: 0.25,
  hum50Hz: false,
  humAmp: 0.5,
  chirpEnabled: false,
  chirpStartHz: 80,
  chirpEndHz: 3200,
};

export const GENERATOR_PRESETS: GeneratorPreset[] = [
  {
    id: 'noisy-dual',
    labelEn: 'Noisy Dual-Tone (120 + 1850 Hz)',
    labelZh: '含噪双音 (120 + 1850 Hz)',
    config: DEFAULT_GENERATOR_CONFIG,
  },
  {
    id: 'mains-hum',
    labelEn: '50 Hz Mains Hum + Sensor',
    labelZh: '50 Hz 工频干扰 + 传感器信号',
    config: {
      sampleRate: 2000,
      numSamples: 4096,
      tone1FreqHz: 12,
      tone1Amp: 1.0,
      tone2FreqHz: 240,
      tone2Amp: 0.2,
      noiseAmp: 0.12,
      hum50Hz: true,
      humAmp: 0.75,
      chirpEnabled: false,
      chirpStartHz: 20,
      chirpEndHz: 800,
    },
  },
  {
    id: 'chirp',
    labelEn: 'Linear Chirp Sweep',
    labelZh: '线性扫频信号 (Chirp)',
    config: {
      sampleRate: 10000,
      numSamples: 4096,
      tone1FreqHz: 120,
      tone1Amp: 0,
      tone2FreqHz: 1850,
      tone2Amp: 0,
      noiseAmp: 0.08,
      hum50Hz: false,
      humAmp: 0.3,
      chirpEnabled: true,
      chirpStartHz: 80,
      chirpEndHz: 3200,
    },
  },
];

// Fast deterministic PRNG (xorshift32) for reproducible smooth noise animation
function nextNoise(state: { seed: number }): number {
  let x = state.seed | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.seed = x;
  // Approximate zero-mean uniform [-1, 1]
  return ((x >>> 0) / 0xffffffff) * 2 - 1;
}

export function generateSignalFrame(config: GeneratorConfig, timeOffsetSec: number): Float64Array {
  const n = Math.max(64, Math.min(65536, Math.round(config.numSamples)));
  const fs = Math.max(10, config.sampleRate);
  const out = new Float64Array(n);
  const durationSec = n / fs;
  const rng = { seed: (Math.floor(timeOffsetSec * 10000) ^ 0x9e3779b9) || 123456789 };

  for (let i = 0; i < n; i++) {
    const tLocal = i / fs;
    const t = timeOffsetSec + tLocal;
    let v = 0;

    if (config.chirpEnabled) {
      const f0 = config.chirpStartHz;
      const f1 = config.chirpEndHz;
      const k = (f1 - f0) / Math.max(durationSec, 1e-6);
      const tWrapped = (t % durationSec + durationSec) % durationSec;
      v += Math.sin(2 * Math.PI * (f0 * tWrapped + 0.5 * k * tWrapped * tWrapped));
    } else {
      if (config.tone1Amp > 0) {
        v += config.tone1Amp * Math.sin(2 * Math.PI * config.tone1FreqHz * t);
      }
      if (config.tone2Amp > 0) {
        v += config.tone2Amp * Math.sin(2 * Math.PI * config.tone2FreqHz * t);
      }
    }

    if (config.hum50Hz) {
      v += config.humAmp * Math.sin(2 * Math.PI * 50 * t);
    }

    if (config.noiseAmp > 0) {
      // Sum two uniform samples for triangular-shaped noise
      const nSample = 0.5 * (nextNoise(rng) + nextNoise(rng));
      v += config.noiseAmp * nSample;
    }

    out[i] = v;
  }

  return out;
}
