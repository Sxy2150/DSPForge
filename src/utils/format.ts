export function formatFreq(hz: number): string {
  const abs = Math.abs(hz);
  if (abs >= 1_000_000) {
    const mhz = hz / 1_000_000;
    return `${mhz.toFixed(abs >= 10_000_000 ? 2 : 3)} MHz`;
  }
  if (abs >= 1_000) {
    const khz = hz / 1_000;
    return `${khz.toFixed(abs >= 100_000 ? 1 : 2)} kHz`;
  }
  return `${hz.toFixed(abs >= 100 ? 1 : 2)} Hz`;
}

export function formatSampleRate(fs: number): string {
  if (fs >= 1_000_000) {
    const m = fs / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(2)} MHz`;
  }
  if (fs >= 1_000) {
    const k = fs / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(2)} kHz`;
  }
  return `${Number(fs.toPrecision(5))} Hz`;
}

export function pickTimeAxisScale(durationSec: number): { unit: string; factor: number } {
  if (durationSec < 1e-5) {
    return { unit: 'ns', factor: 1e9 };
  }
  if (durationSec < 0.005) {
    return { unit: 'µs', factor: 1e6 };
  }
  if (durationSec < 5) {
    return { unit: 'ms', factor: 1e3 };
  }
  return { unit: 's', factor: 1 };
}

export function formatTimeDelta(deltaInUnit: number, unit: string): {
  timeText: string;
  invFreqText: string;
} {
  const factorToSec =
    unit === 'ns' ? 1e-9 : unit === 'µs' ? 1e-6 : unit === 'ms' ? 1e-3 : 1;
  const sec = deltaInUnit * factorToSec;
  const timeText = `${deltaInUnit.toFixed(deltaInUnit >= 100 ? 1 : 2)} ${unit}`;
  const invFreqText = sec > 1e-12 ? formatFreq(1 / sec) : '';
  return { timeText, invFreqText };
}

export function formatOhm(val: number): string {
  if (val >= 1e6) return `${(val / 1e6).toFixed(2)} MΩ`;
  if (val >= 1e3) return `${(val / 1e3).toFixed(2)} kΩ`;
  return `${val.toFixed(val >= 100 ? 0 : 1)} Ω`;
}

export function formatFarad(val: number): string {
  if (val >= 1e-3) return `${(val * 1e3).toFixed(2)} mF`;
  if (val >= 1e-6) return `${(val * 1e6).toFixed(2)} µF`;
  if (val >= 1e-9) return `${(val * 1e9).toFixed(2)} nF`;
  return `${(val * 1e12).toFixed(1)} pF`;
}

export function formatHenry(val: number): string {
  if (val >= 1) return `${val.toFixed(2)} H`;
  if (val >= 1e-3) return `${(val * 1e3).toFixed(2)} mH`;
  if (val >= 1e-6) return `${(val * 1e6).toFixed(2)} µH`;
  return `${(val * 1e9).toFixed(1)} nH`;
}
