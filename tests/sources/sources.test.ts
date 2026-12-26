import { describe, expect, it, vi } from 'vitest';
import { RingBuffer } from '../../src/sources/ringBuffer';
import { generateSignalFrame, GENERATOR_PRESETS } from '../../src/sources/generator';
import { parseCsvText, parseWavBuffer } from '../../src/sources/fileParser';
import { FireWaterDecoder, JustFloatDecoder, WebSerialSession } from '../../src/sources/serial';

function buildSyntheticWav16(samples: number[], sampleRate: number): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return buffer;
}

describe('RingBuffer', () => {
  it('preserves latest capacity items in chronological order after wrap-around', () => {
    const rb = new RingBuffer(4);
    rb.pushBatch([10, 20, 30, 40, 50, 60]);
    expect(rb.length).toBe(4);
    expect(Array.from(rb.toFloat64Array())).toEqual([30, 40, 50, 60]);
  });
});

describe('Generator source', () => {
  it('generates deterministic finite frames for all built-in presets', () => {
    for (const preset of GENERATOR_PRESETS) {
      const frame = generateSignalFrame(preset.config, 0);
      expect(frame.length).toBe(preset.config.numSamples);
      for (let i = 0; i < frame.length; i++) {
        expect(Number.isFinite(frame[i])).toBe(true);
      }
    }
  });

  it('produces accurate MHz carrier and AM sidebands at 20 MHz sample rate', async () => {
    const { computeSpectrum } = await import('../../src/dsp/fft');
    const amPreset = GENERATOR_PRESETS.find((p) => p.id === 'hf-am');
    expect(amPreset).toBeDefined();
    const frame = generateSignalFrame({ ...amPreset!.config, noiseAmp: 0 }, 0);
    const spec = computeSpectrum(frame, amPreset!.config.sampleRate, {
      size: 4096,
      window: 'hann',
      maxPeaks: 3,
    });
    expect(Math.abs(spec.peaks[0].freqHz - 2_000_000)).toBeLessThan(5_000);
    // Upper and lower AM sidebands at 2.0 MHz ± 150 kHz
    const sidebandFreqs = spec.peaks.slice(1).map((p) => p.freqHz).sort((a, b) => a - b);
    expect(Math.abs(sidebandFreqs[0] - 1_850_000)).toBeLessThan(8_000);
    expect(Math.abs(sidebandFreqs[1] - 2_150_000)).toBeLessThan(8_000);
  });
});

describe('CSV and WAV file parsers', () => {
  it.each(['CH1,CH2\n', ''])('keeps a ramp channel with header %j', (header) => {
    const parsed = parseCsvText(header + '0,3\n1,2\n2,4');
    expect(parsed.channelNames).toEqual(['CH1', 'CH2']);
    expect(Array.from(parsed.channels[0])).toEqual([0, 1, 2]);
    expect(parsed.inferredSampleRate).toBeNull();
  });

  it.each([
    ['time_ms', 0.1, 10_000],
    ['time [µs]', 0.1, 10_000_000],
    ['time', 0.2, 5],
  ])('uses the timestamp unit and preserves the inferred rate for %s', (header, step, rate) => {
    const parsed = parseCsvText(`${header},CH1\n0,1\n${step},2\n${2 * step},3`);
    expect(parsed.sampleRate).toBeCloseTo(rate);
    expect(parsed.channelNames).toEqual(['CH1']);
  });

  it('keeps missing fields from shifting a sample to a different CSV column', () => {
    const parsed = parseCsvText('a,b,c\n1,,30\n2,20,40\n3,21,50');
    expect(parsed.channels.map((ch) => Array.from(ch))).toEqual([[2, 3], [20, 21], [40, 50]]);
  });

  it('parses CSV with header and monotonic time column, inferring sample rate', () => {
    const csv = [
      'time_s,ch1,ch2',
      '0.000,0.0,1.0',
      '0.001,0.5,0.8',
      '0.002,1.0,0.6',
      '0.003,0.5,0.4',
    ].join('\n');

    const parsed = parseCsvText(csv);
    expect(parsed.channels.length).toBe(2);
    expect(parsed.channelNames).toEqual(['ch1', 'ch2']);
    expect(parsed.inferredSampleRate).toBeCloseTo(1000, 1);
    expect(Array.from(parsed.channels[0])).toEqual([0, 0.5, 1.0, 0.5]);
  });

  it('decodes synthetic 16-bit PCM WAV buffer accurately', () => {
    const input = [0, 0.5, 1.0, -0.5, -1.0];
    const wav = buildSyntheticWav16(input, 16000);
    const parsed = parseWavBuffer(wav);
    expect(parsed.sampleRate).toBe(16000);
    expect(parsed.channels.length).toBe(1);
    for (let i = 0; i < input.length; i++) {
      expect(parsed.channels[0][i]).toBeCloseTo(input[i], 3);
    }
  });

  it('throws clear error on invalid WAV buffer', () => {
    const bad = new ArrayBuffer(16);
    expect(() => parseWavBuffer(bad)).toThrow(/RIFF|WAV/i);
  });
});

describe('WebSerial protocol decoders', () => {
  it('ignores JustFloat delimiters that straddle two valid payload values', () => {
    const packet = Uint8Array.of(0, 0, 0, 0x80, 0x7f, 0, 0x80, 0x3f, 0, 0, 0x80, 0x7f);
    const view = new DataView(packet.buffer);
    const decoder = new JustFloatDecoder();
    expect(decoder.feed(packet.subarray(0, 9))).toEqual([]);
    expect(decoder.feed(packet.subarray(9))).toEqual([[view.getFloat32(0, true), view.getFloat32(4, true)]]);
    expect(decoder.droppedFrames).toBe(0);
  });

  it('releases and closes the port once after a read error so it can reopen', async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    let opened = false;
    const close = vi.fn(async () => {
      expect(port.readable.locked).toBe(false);
      opened = false;
    });
    const port = {
      readable: new ReadableStream<Uint8Array>(),
      async open() {
        if (opened) throw new Error('Port already open');
        opened = true;
        this.readable = new ReadableStream({ start(value) { controller = value; } });
      },
      close,
    };
    const onDisconnect = vi.fn();
    const callbacks = { onSamples: vi.fn(), onDisconnect };
    const session = new WebSerialSession();
    vi.stubGlobal('navigator', { serial: { requestPort: async () => port } });
    try {
      await session.connect(115200, 'firewater', callbacks);
      controller.error(new Error('Read failed'));
      await vi.waitFor(() => expect(onDisconnect).toHaveBeenCalledExactlyOnceWith('Read failed'));
      expect(close).toHaveBeenCalledTimes(1);
      await session.connect(115200, 'firewater', callbacks);
      await session.disconnect();
      expect(close).toHaveBeenCalledTimes(2);
      expect(onDisconnect).toHaveBeenCalledTimes(1);
    } finally {
      await session.disconnect();
      vi.unstubAllGlobals();
    }
  });

  it('decodes FireWater CSV lines and counts malformed lines without throwing', () => {
    const dec = new FireWaterDecoder();
    const frames = dec.feed('ch0: 1.25, 2.50\nnot_a_number\n3.75, 4.00\n5.0');
    expect(frames).toEqual([
      [1.25, 2.5],
      [3.75, 4.0],
    ]);
    expect(dec.droppedFrames).toBe(1);
    // Remaining incomplete tail completes on next chunk
    const next = dec.feed('0, 6.00\n');
    expect(next).toEqual([[5.0, 6.0]]);
  });

  it('decodes VOFA+ JustFloat binary frames split across fragmented chunks', () => {
    const dec = new JustFloatDecoder();
    // 2 floats (1.5, -2.25) + tail 00 00 80 7F
    const packet = new Uint8Array(12);
    const dv = new DataView(packet.buffer);
    dv.setFloat32(0, 1.5, true);
    dv.setFloat32(4, -2.25, true);
    packet[8] = 0x00;
    packet[9] = 0x00;
    packet[10] = 0x80;
    packet[11] = 0x7f;

    const part1 = dec.feed(packet.subarray(0, 7));
    expect(part1).toEqual([]);
    const part2 = dec.feed(packet.subarray(7));
    expect(part2.length).toBe(1);
    expect(part2[0][0]).toBeCloseTo(1.5, 5);
    expect(part2[0][1]).toBeCloseTo(-2.25, 5);
  });
});
