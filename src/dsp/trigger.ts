import type { TriggerConfig, TriggerStatus } from '../types/signal';

export interface TriggerAlignedResult {
  rawAligned: Float64Array;
  filteredAligned: Float64Array | null;
  status: TriggerStatus;
}

/**
 * Finds an edge trigger crossing with hysteresis and sub-sample linear interpolation,
 * then aligns both raw and filtered waveforms by the exact same fractional index
 * so periodic signals lock rock-solid still on screen while preserving phase delay.
 */
export function alignWithTrigger(
  raw: Float64Array,
  filtered: Float64Array | null,
  config: TriggerConfig,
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

  // Use filtered signal for trigger lock if active (cleaner against noise), else raw
  const ref = filtered ?? raw;

  // Skip initial filter transient when measuring bounds & searching trigger
  const transientSkip = filtered ? Math.min(Math.floor(n * 0.15), 256) : 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = transientSkip; i < n; i++) {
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
  const hyst = Math.max(1e-6, span * 0.05);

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
    // Auto-roll fallback when no crossing found (e.g., pure DC or level out of range)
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
