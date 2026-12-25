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

    // Trigger point should sit accurately near level = 0 with positive slope on both frames
    const trigPos = Math.floor(a.rawAligned.length * a.status.preTriggerFrac);
    expect(Math.abs(a.rawAligned[trigPos])).toBeLessThan(0.02);
    expect(Math.abs(b.rawAligned[trigPos])).toBeLessThan(0.02);
    expect(a.rawAligned[trigPos + 1]).toBeGreaterThan(a.rawAligned[trigPos]);

    // Entire waveforms should overlay closely (sub-sample lock eliminates scrolling jitter)
    let maxDiff = 0;
    for (let i = 0; i < a.rawAligned.length; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(a.rawAligned[i] - b.rawAligned[i]));
    }
    expect(maxDiff).toBeLessThan(0.03);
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
    expect(Math.abs(res.rawAligned[trigPos])).toBeLessThan(0.02);
    expect(res.rawAligned[trigPos + 1]).toBeLessThan(res.rawAligned[trigPos]);
  });

  it('passes buffer through unchanged when trigger mode is off', () => {
    const arr = new Float64Array([0, 1, 2, 3, 4]);
    const res = alignWithTrigger(arr, null, { mode: 'off', autoLevel: true, level: 0 });
    expect(res.rawAligned).toBe(arr);
    expect(res.status.triggered).toBe(false);
  });
});
