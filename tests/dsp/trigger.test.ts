import { describe, expect, it } from 'vitest';
import { alignWithTrigger } from '../../src/dsp/trigger';

describe('Oscilloscope edge trigger with sub-sample alignment', () => {
  it('locks two phase-shifted sine frames to identical zero-crossing positions', () => {
    const fs = 10_000;
    const freq = 317; // non-integer cycles to force sub-sample phase shift
    const n = 4096;

    const makeFrame = (phaseRad: number) => {
      const arr = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        arr[i] = Math.sin((2 * Math.PI * freq * i) / fs + phaseRad);
      }
      return arr;
    };

    const a = alignWithTrigger(makeFrame(0.13), null, {
      mode: 'rising',
      autoLevel: true,
      level: 0,
    });
    const b = alignWithTrigger(makeFrame(2.47), null, {
      mode: 'rising',
      autoLevel: true,
      level: 0,
    });

    expect(a.status.triggered).toBe(true);
    expect(b.status.triggered).toBe(true);
    expect(a.rawAligned.length).toBe(b.rawAligned.length);

    // Exact zero-crossing lies between trigPos and trigPos+1 with subSampleOffset in [0, 1]
    const trigPos = Math.floor(a.rawAligned.length * a.status.preTriggerFrac);
    expect(a.rawAligned[trigPos]).toBeLessThanOrEqual(0.01);
    expect(a.rawAligned[trigPos + 1]).toBeGreaterThanOrEqual(-0.01);
    expect(b.rawAligned[trigPos]).toBeLessThanOrEqual(0.01);
    expect(b.rawAligned[trigPos + 1]).toBeGreaterThanOrEqual(-0.01);

    // Interpolated value at exact sub-sample trigger position is ~0 on both frames
    const interpAt = (res: typeof a) =>
      res.rawAligned[trigPos] * (1 - res.status.subSampleOffset) +
      res.rawAligned[trigPos + 1] * res.status.subSampleOffset;
    expect(Math.abs(interpAt(a))).toBeLessThan(0.02);
    expect(Math.abs(interpAt(b))).toBeLessThan(0.02);
  });

  it('preserves 100% amplitude for high-frequency AM near Nyquist (182 kHz @ 500 kHz)', () => {
    const fs = 500_000;
    const n = 4096;
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      raw[i] = (1 + 0.45 * Math.sin(2 * Math.PI * 46065 * t)) * Math.sin(2 * Math.PI * 182188 * t);
    }
    const res = alignWithTrigger(raw, null, { mode: 'rising', autoLevel: true, level: 0 }, fs, 182188);
    let maxVal = 0;
    for (let i = 0; i < res.rawAligned.length; i++) {
      maxVal = Math.max(maxVal, Math.abs(res.rawAligned[i]));
    }
    // Must stay near 1.45 V peak (zero linear-interpolation attenuation)
    expect(maxVal).toBeGreaterThan(1.4);
  });

  it('triggers on falling edge with negative slope', () => {
    const n = 2048;
    const arr = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      arr[i] = Math.sin((2 * Math.PI * 100 * i) / 10000 + 1.1);
    }
    const res = alignWithTrigger(arr, null, { mode: 'falling', autoLevel: true, level: 0 });
    expect(res.status.triggered).toBe(true);
    const trigPos = Math.floor(res.rawAligned.length * res.status.preTriggerFrac);
    expect(res.rawAligned[trigPos]).toBeGreaterThanOrEqual(-0.01);
    expect(res.rawAligned[trigPos + 1]).toBeLessThanOrEqual(0.01);
  });

  it('locks stably onto 120 Hz main tone even with large 1850 Hz ripple (HF-Reject)', () => {
    const fs = 10_000;
    const n = 4096;
    const makeComposite = (phase120: number, phase1850: number) => {
      const arr = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        arr[i] =
          1.0 * Math.sin((2 * Math.PI * 120 * i) / fs + phase120) +
          0.45 * Math.sin((2 * Math.PI * 1850 * i) / fs + phase1850);
      }
      return arr;
    };

    const a = alignWithTrigger(
      makeComposite(0.3, 0.1),
      null,
      { mode: 'rising', autoLevel: true, level: 0 },
      fs,
      120,
    );
    const b = alignWithTrigger(
      makeComposite(2.7, 1.9),
      null,
      { mode: 'rising', autoLevel: true, level: 0 },
      fs,
      120,
    );

    expect(a.status.triggered).toBe(true);
    expect(b.status.triggered).toBe(true);
    // Measure 120 Hz fundamental phase alignment between frame A and frame B via correlation
    const len = a.rawAligned.length;
    const sinDot = (sig: Float64Array) => {
      let re = 0;
      let im = 0;
      for (let i = 0; i < len; i++) {
        const ang = (2 * Math.PI * 120 * i) / fs;
        re += sig[i] * Math.cos(ang);
        im += sig[i] * Math.sin(ang);
      }
      return Math.atan2(im, re);
    };
    const phaseDiff = Math.abs(sinDot(a.rawAligned) - sinDot(b.rawAligned));
    expect(phaseDiff).toBeLessThan(0.15);
  });

  it('passes buffer through unchanged when trigger mode is off', () => {
    const arr = new Float64Array([0, 1, 2, 3, 4]);
    const res = alignWithTrigger(arr, null, { mode: 'off', autoLevel: true, level: 0 });
    expect(res.rawAligned).toBe(arr);
    expect(res.status.triggered).toBe(false);
  });
});
