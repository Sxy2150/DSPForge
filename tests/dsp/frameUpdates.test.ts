import { describe, expect, it } from 'vitest';
import { FrameUpdates } from '../../src/workers/frameUpdates';

describe('DSP frame and metrics updates', () => {
  it('publishes metrics for the only CSV frame when switching from a live source inside the throttle interval', () => {
    const updates = new FrameUpdates('file');
    const firstFile = updates.startFrame('file')!;
    expect(updates.finishFrame(firstFile, 100)).toBe('frame-and-metrics');

    updates.selectSource('generator');
    const live = updates.startFrame('generator')!;
    expect(updates.finishFrame(live, 200)).toBe('frame-and-metrics');

    updates.selectSource('file');
    const returningFile = updates.startFrame('file')!;
    expect(updates.finishFrame(returningFile, 210)).toBe('frame-and-metrics');

    const changedChannel = updates.startFrame('file')!;
    expect(updates.finishFrame(changedChannel, 220)).toBe('frame-and-metrics');
  });

  it('ignores an in-flight live result and superseded CSV results', () => {
    const updates = new FrameUpdates('serial');
    const live = updates.startFrame('serial')!;
    updates.selectSource('file');
    expect(updates.startFrame('serial')).toBeNull();
    const previousFile = updates.startFrame('file')!;
    const latestFile = updates.startFrame('file')!;
    expect(updates.finishFrame(live, 100)).toBe('discard');
    expect(updates.finishFrame(previousFile, 110)).toBe('discard');
    expect(updates.finishFrame(latestFile, 120)).toBe('frame-and-metrics');
  });

  it('continues drawing live frames while throttling the metrics bar', () => {
    const updates = new FrameUpdates('generator');
    expect(updates.finishFrame(updates.startFrame('generator')!, 100)).toBe('frame-and-metrics');
    expect(updates.finishFrame(updates.startFrame('generator')!, 120)).toBe('frame');
    expect(updates.finishFrame(updates.startFrame('generator')!, 200)).toBe('frame-and-metrics');
  });
});
