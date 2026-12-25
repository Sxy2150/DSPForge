import { processFrame } from '../dsp/pipeline';
import type { DspRequest, DspResponse } from '../types/signal';

export type DspResultHandler = (res: DspResponse) => void;

/**
 * Wraps dsp.worker.ts with a 1-slot pending queue (latest-frame-wins)
 * so high-rate live sources never accumulate backpressure latency.
 */
export class DspWorkerClient {
  private worker: Worker | null = null;
  private busy = false;
  private pending: DspRequest | null = null;
  private handler: DspResultHandler;

  constructor(handler: DspResultHandler) {
    this.handler = handler;
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./dsp.worker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.onmessage = (event: MessageEvent<DspResponse>) => {
          this.busy = false;
          this.handler(event.data);
          this.flushPending();
        };
        this.worker.onerror = () => {
          // Graceful fallback to synchronous processing if worker fails
          this.worker?.terminate();
          this.worker = null;
          this.busy = false;
          this.flushPending();
        };
      } catch {
        this.worker = null;
      }
    }
  }

  submit(req: DspRequest): void {
    if (!this.worker) {
      this.handler(processFrame(req));
      return;
    }

    if (this.busy) {
      this.pending = req;
      return;
    }

    this.dispatch(req);
  }

  private dispatch(req: DspRequest): void {
    if (!this.worker) {
      this.handler(processFrame(req));
      return;
    }
    this.busy = true;
    this.worker.postMessage(req);
  }

  private flushPending(): void {
    if (this.pending && !this.busy) {
      const next = this.pending;
      this.pending = null;
      this.dispatch(next);
    }
  }

  dispose(): void {
    this.pending = null;
    this.busy = false;
    this.worker?.terminate();
    this.worker = null;
  }
}
