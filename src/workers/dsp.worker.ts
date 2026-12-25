/// <reference lib="webworker" />

import { processFrame } from '../dsp/pipeline';
import type { DspRequest } from '../types/signal';

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<DspRequest>) => {
  const response = processFrame(event.data);
  ctx.postMessage(response);
};
