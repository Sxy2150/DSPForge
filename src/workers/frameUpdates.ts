import type { SignalSourceKind } from '../types/signal';

/** Decides which Worker results can update the plot and top-bar metrics. */
export class FrameUpdates {
  private requestId = 0;
  private firstAcceptedId = 1;
  private lastMetricsUpdate = -Infinity;

  constructor(private source: SignalSourceKind) {}

  selectSource(source: SignalSourceKind): void {
    if (source === this.source) return;
    this.source = source;
    this.firstAcceptedId = this.requestId + 1;
    this.lastMetricsUpdate = -Infinity;
  }

  startFrame(source: SignalSourceKind): number | null {
    if (source !== this.source) return null;
    const id = ++this.requestId;
    if (source === 'file') this.firstAcceptedId = id;
    return id;
  }

  finishFrame(id: number, now: number): 'discard' | 'frame' | 'frame-and-metrics' {
    if (id < this.firstAcceptedId) return 'discard';
    // CSV processing is one-shot, so there may be no next result after this frame.
    if (this.source === 'file' || now - this.lastMetricsUpdate > 90) {
      this.lastMetricsUpdate = now;
      return 'frame-and-metrics';
    }
    return 'frame';
  }
}
