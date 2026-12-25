import type { TriggerConfig, TriggerStatus } from '../types/signal';

export interface TriggerAlignedResult {
  rawAligned: Float64Array;
  filteredAligned: Float64Array | null;
  status: TriggerStatus;
}

/**
 * Zero-phase forward-backward 1-pole lowpass (HF-Reject) used ONLY on the
 * trigger comparator path so high-frequency interference / white noise does
 * not cause false multi-crossing jitter while the displayed trace stays untouched.
 */
function zeroPhaseHfReject(
  src: Float64Array,
  sampleRate: number,
  dominantFreqHz: number,
): Float64Array {
  const n = src.length;
  if (n < 16 || dominantFreqHz <= 0 || sampleRate <= 0) return src;

  const fc = Math.min(sampleRate * 0.42, Math.max(dominantFreqHz * 1.8, sampleRate * 0.002));
  // If dominant frequency is already high relative to fs, light smoothing only
  if (fc >= sampleRate * 0.35) return src;

  const rc = 1 / (2 * Math.PI * fc);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);

  // Forward pass
  const fwd = new Float64Array(n);
  fwd[0] = src[0];
  for (let i = 1; i < n; i++) {
    fwd[i] = fwd[i - 1] + alpha * (src[i] - fwd[i - 1]);
  }

  // Backward pass (cancels phase lag -> zero phase shift)
  const out = new Float64Array(n);
  out[n - 1] = fwd[n - 1];
  for (let i = n - 2; i >= 0; i--) {
    out[i] = out[i + 1] + alpha * (fwd[i] - out[i + 1]);
  }
  return out;
}

/**
 * Finds an edge trigger crossing with HF-Reject comparator smoothing, hysteresis,
 * and sub-sample linear interpolation, then aligns both raw and filtered waveforms
 * by the exact same fractional index so periodic signals lock rock-solid still.
 */
export function alignWithTrigger(
  raw: Float64Array,
  filtered: Float64Array | null,
  config: TriggerConfig,
  sampleRate = 10_000,
  dominantFreqHz = 0,
): TriggerAlignedResult {
  const n = raw.length;
  if (config.mode === 'off' || n < 32) {
    return {
      rawAligned: raw,
      filteredAligned: filtered,
      status: {
        mode: config.mode,
        triggered: false,
        level: config.level,
        preTriggerFrac: 0.1,
      },
    };
  }

  const baseRef = filtered ?? raw;
  const ref = zeroPhaseHfReject(baseRef, sampleRate, dominantFreqHz);

  // Skip initial filter / edge transient
  const transientSkip = Math.min(Math.floor(n * 0.15), 256);
  let min = Infinity;
  let max = -Infinity;
  for (let i = transientSkip; i < n - 16; i++) {
    const v = ref[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = -1;
    max = 1;
  }

  const level = config.autoLevel ? 0.5 * (min + max) : config.level;
  const span = max - min;
  const hyst = Math.max(1e-6, span * 0.12);

  const displayLen = Math.max(32, Math.floor(n * 0.65));
  const preTriggerFrac = 0.1;
  const preTrigger = Math.floor(displayLen * preTriggerFrac);
  const searchStart = Math.max(transientSkip + 1, preTrigger + 1);
  const searchEnd = n - (displayLen - preTrigger) - 2;

  if (searchEnd <= searchStart || span < 1e-9) {
    return {
      rawAligned: raw,
      filteredAligned: filtered,
      status: { mode: config.mode, triggered: false, level, preTriggerFrac },
    };
  }

  let armed = false;
  let triggerIdx = -1;
  let frac = 0;

  for (let i = searchStart; i <= searchEnd; i++) {
    const prev = ref[i - 1];
    const curr = ref[i];

    if (config.mode === 'rising') {
      if (!armed && prev <= level - hyst) {
        armed = true;
      }
      if (armed && prev < level && curr >= level) {
        const denom = curr - prev;
        frac = denom > 1e-12 ? Math.max(0, Math.min(1, (level - prev) / denom)) : 0;
        triggerIdx = i - 1;
        break;
      }
    } else {
      if (!armed && prev >= level + hyst) {
        armed = true;
      }
      if (armed && prev > level && curr <= level) {
        const denom = prev - curr;
        frac = denom > 1e-12 ? Math.max(0, Math.min(1, (prev - level) / denom)) : 0;
        triggerIdx = i - 1;
        break;
      }
    }
  }

  if (triggerIdx < 0) {
    const sliceStart = Math.max(0, n - displayLen);
    return {
      rawAligned: raw.subarray(sliceStart, sliceStart + displayLen),
      filteredAligned: filtered ? filtered.subarray(sliceStart, sliceStart + displayLen) : null,
      status: { mode: config.mode, triggered: false, level, preTriggerFrac },
    };
  }

  const baseStart = triggerIdx - preTrigger;

  const interpolateSlice = (src: Float64Array): Float64Array => {
    const out = new Float64Array(displayLen);
    const invFrac = 1 - frac;
    for (let k = 0; k < displayLen; k++) {
      const idx = baseStart + k;
      if (idx >= 0 && idx + 1 < src.length) {
        out[k] = src[idx] * invFrac + src[idx + 1] * frac;
      } else if (idx >= 0 && idx < src.length) {
        out[k] = src[idx];
      }
    }
    return out;
  };

  return {
    rawAligned: interpolateSlice(raw),
    filteredAligned: filtered ? interpolateSlice(filtered) : null,
    status: {
      mode: config.mode,
      triggered: true,
      level,
      preTriggerFrac,
    },
  };
}
