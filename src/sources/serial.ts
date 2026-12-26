import type { SerialProtocol } from '../types/signal';

/**
 * Decodes newline-delimited CSV / VOFA+ FireWater frames.
 * Supports optional label prefixes like "ch0: 1.23, 4.56".
 */
export class FireWaterDecoder {
  private partial = '';
  public droppedFrames = 0;

  reset(): void {
    this.partial = '';
    this.droppedFrames = 0;
  }

  feed(chunk: string): number[][] {
    this.partial += chunk;
    const lines = this.partial.split(/\r?\n/);
    this.partial = lines.pop() ?? '';

    const frames: number[][] = [];
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const colonIdx = trimmed.lastIndexOf(':');
      const payload = colonIdx >= 0 ? trimmed.slice(colonIdx + 1) : trimmed;
      const tokens = payload
        .split(/[,\s;]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      if (tokens.length === 0) {
        this.droppedFrames++;
        continue;
      }

      const values: number[] = [];
      let valid = true;
      for (const tok of tokens) {
        const num = Number(tok);
        if (!Number.isFinite(num)) {
          valid = false;
          break;
        }
        values.push(num);
      }

      if (valid && values.length > 0) {
        frames.push(values);
      } else {
        this.droppedFrames++;
      }
    }

    return frames;
  }
}

/**
 * Decodes VOFA+ JustFloat binary packets:
 * N little-endian IEEE-754 float32 channels followed by tail bytes [0x00, 0x00, 0x80, 0x7F].
 */
export class JustFloatDecoder {
  private buffer: number[] = [];
  public droppedFrames = 0;
  private readonly maxBufferBytes = 4096;

  reset(): void {
    this.buffer = [];
    this.droppedFrames = 0;
  }

  feed(chunk: Uint8Array): number[][] {
    for (let i = 0; i < chunk.length; i++) {
      this.buffer.push(chunk[i]);
    }

    const frames: number[][] = [];

    while (this.buffer.length >= 8) {
      let tailPos = -1;
      for (let i = 0; i <= this.buffer.length - 4; i += 4) {
        if (
          this.buffer[i] === 0x00 &&
          this.buffer[i + 1] === 0x00 &&
          this.buffer[i + 2] === 0x80 &&
          this.buffer[i + 3] === 0x7f
        ) {
          tailPos = i;
          break;
        }
      }

      if (tailPos < 0) {
        if (this.buffer.length > this.maxBufferBytes) {
          // Recover from a framing slip by finding a delimiter at any byte offset
          // only after the aligned search has failed and the buffer limit is reached.
          let discard = this.buffer.length - 3;
          for (let i = this.buffer.length - 4; i >= 0; i--) {
            if (this.buffer[i] === 0 && this.buffer[i + 1] === 0 &&
                this.buffer[i + 2] === 0x80 && this.buffer[i + 3] === 0x7f) {
              discard = i + 4;
              break;
            }
          }
          this.buffer.splice(0, discard);
          this.droppedFrames++;
        }
        break;
      }

      const payloadBytes = this.buffer.slice(0, tailPos);
      this.buffer.splice(0, tailPos + 4);

      if (payloadBytes.length === 0) {
        this.droppedFrames++;
        continue;
      }

      const u8 = new Uint8Array(payloadBytes);
      const dv = new DataView(u8.buffer);
      const chCount = payloadBytes.length / 4;
      const values: number[] = [];
      let valid = true;
      for (let c = 0; c < chCount; c++) {
        const v = dv.getFloat32(c * 4, true);
        if (!Number.isFinite(v)) {
          valid = false;
          break;
        }
        values.push(v);
      }

      if (valid) {
        frames.push(values);
      } else {
        this.droppedFrames++;
      }
    }

    return frames;
  }
}

interface WebSerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(): Promise<WebSerialPortLike>;
  };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export interface SerialConnectionCallbacks {
  onSamples: (frames: number[][], droppedFrames: number) => void;
  onDisconnect: (reason?: string) => void;
}

export class WebSerialSession {
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private running = false;
  private cancelled = false;
  private readonly fireWater = new FireWaterDecoder();
  private readonly justFloat = new JustFloatDecoder();
  private readTask: Promise<void> | null = null;

  async connect(
    baudRate: number,
    protocol: SerialProtocol,
    callbacks: SerialConnectionCallbacks,
  ): Promise<void> {
    this.cancelled = false;
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      throw new Error('WebSerial API is only supported in Chromium-based browsers (Chrome, Edge).');
    }

    const port = await nav.serial.requestPort();
    if (this.cancelled) return;
    await port.open({ baudRate });
    if (this.cancelled) {
      await port.close();
      return;
    }
    this.running = true;
    this.fireWater.reset();
    this.justFloat.reset();

    this.readTask = this.readLoop(port, protocol, callbacks);
  }

  private async readLoop(
    port: WebSerialPortLike,
    protocol: SerialProtocol,
    callbacks: SerialConnectionCallbacks,
  ): Promise<void> {
    let reason: string | undefined;
    const textDecoder = new TextDecoder();
    try {
      if (!port.readable) throw new Error('Serial port has no readable stream.');
      this.reader = port.readable.getReader();
      while (this.running) {
        const { value, done } = await this.reader.read();
        if (done || !this.running) break;
        if (!value || value.length === 0) continue;

        if (protocol === 'firewater') {
          const text = textDecoder.decode(value, { stream: true });
          const frames = this.fireWater.feed(text);
          if (frames.length > 0 || this.fireWater.droppedFrames > 0) {
            callbacks.onSamples(frames, this.fireWater.droppedFrames);
          }
        } else {
          const frames = this.justFloat.feed(value);
          if (frames.length > 0 || this.justFloat.droppedFrames > 0) {
            callbacks.onSamples(frames, this.justFloat.droppedFrames);
          }
        }
      }
    } catch (err) {
      reason = err instanceof Error ? err.message : 'Serial read error';
    } finally {
      try {
        this.reader?.releaseLock();
      } catch {
        // Ignore release errors during forced disconnect
      }
      this.reader = null;
      const notify = this.running;
      this.running = false;
      try {
        await port.close();
      } catch (err) {
        reason ??= err instanceof Error ? err.message : 'Serial close error';
      }
      if (notify) callbacks.onDisconnect(reason);
    }
  }

  async disconnect(): Promise<void> {
    this.cancelled = true;
    this.running = false;
    try {
      await this.reader?.cancel();
    } catch {
      // Ignore cancel error
    }
    try {
      await this.readTask;
    } finally {
      this.readTask = null;
    }
  }
}
