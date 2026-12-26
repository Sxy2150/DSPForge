export interface ParsedFileSignal {
  fileName: string;
  format: 'csv' | 'wav';
  channels: Float64Array[];
  channelNames: string[];
  sampleRate: number;
  inferredSampleRate: number | null;
  truncated: boolean;
  totalSamples: number;
}

const MAX_SAMPLES = 1_000_000;

function detectDelimiter(line: string): RegExp {
  if (line.includes(',')) return /,/;
  if (line.includes('\t')) return /\t/;
  if (line.includes(';')) return /;/;
  return /\s+/;
}

function timeUnitSeconds(header: string): number | null {
  const normalized = header.trim().replace(/^"|"$/g, '').toLowerCase();
  const match = /^(?:time|timestamp|t)(?:[\s_-]*[([]?\s*(s|sec|seconds?|ms|us|µs|μs|ns)\s*[)\]]?)?$/.exec(normalized);
  if (!match) return null;
  if (match[1] === 'ms') return 1e-3;
  if (['us', 'µs', 'μs'].includes(match[1])) return 1e-6;
  if (match[1] === 'ns') return 1e-9;
  return 1;
}

export function parseCsvText(text: string, fileName = 'data.csv'): ParsedFileSignal {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (rawLines.length === 0) {
    throw new Error('CSV file contains no readable rows.');
  }

  const delimiter = detectDelimiter(rawLines[0]);
  const firstTokens = rawLines[0].split(delimiter).map((s) => s.trim());
  const firstNumericCount = firstTokens.filter((tok) => tok !== '' && Number.isFinite(Number(tok))).length;
  const hasHeader = firstNumericCount < firstTokens.length;

  const startRow = hasHeader ? 1 : 0;
  const dataLines = rawLines.slice(startRow);
  if (dataLines.length === 0) {
    throw new Error('CSV file contains only a header row and no numeric samples.');
  }

  const truncated = dataLines.length > MAX_SAMPLES;
  const rowCount = Math.min(dataLines.length, MAX_SAMPLES);
  const colCount = hasHeader ? firstTokens.length : dataLines[0].split(delimiter).length;
  if (colCount === 0) {
    throw new Error('Could not detect numeric columns in CSV.');
  }

  const rawCols: Float64Array[] = Array.from({ length: colCount }, () => new Float64Array(rowCount));
  let validRows = 0;

  for (let r = 0; r < rowCount; r++) {
    const tokens = dataLines[r].split(delimiter).map((s) => s.trim());
    if (tokens.length !== colCount) continue;
    let allFinite = true;
    for (let c = 0; c < colCount; c++) {
      const val = Number(tokens[c]);
      if (tokens[c] === '' || !Number.isFinite(val)) {
        allFinite = false;
        break;
      }
      rawCols[c][validRows] = val;
    }
    if (allFinite) validRows++;
  }

  if (validRows < 2) {
    throw new Error('CSV file needs at least 2 valid numeric rows.');
  }

  const trimmedCols = rawCols.map((col) => col.subarray(0, validRows));
  const colNames = Array.from({ length: colCount }, (_, i) =>
    hasHeader && firstTokens[i] ? firstTokens[i] : `CH${i + 1}`,
  );

  let inferredSampleRate: number | null = null;
  let dataStartCol = 0;
  const secondsPerUnit = hasHeader ? timeUnitSeconds(colNames[0]) : null;
  if (colCount >= 2 && secondsPerUnit !== null) {
    const tCol = trimmedCols[0];
    const meanDt = (tCol[validRows - 1] - tCol[0]) / (validRows - 1);
    const rate = 1 / (meanDt * secondsPerUnit);
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('CSV timestamps must increase at a uniform interval.');
    }
    for (let i = 1; i < validRows; i++) {
      if (Math.abs(tCol[i] - tCol[i - 1] - meanDt) > meanDt * 0.05) {
        throw new Error('CSV timestamps must increase at a uniform interval.');
      }
    }
    inferredSampleRate = rate;
    dataStartCol = 1;
  }

  const channels = trimmedCols.slice(dataStartCol).map((c) => new Float64Array(c));
  const channelNames = colNames.slice(dataStartCol);

  return {
    fileName,
    format: 'csv',
    channels,
    channelNames,
    sampleRate: inferredSampleRate ?? 10000,
    inferredSampleRate,
    truncated,
    totalSamples: validRows,
  };
}

export function parseWavBuffer(buffer: ArrayBuffer, fileName = 'audio.wav'): ParsedFileSignal {
  if (buffer.byteLength < 44) {
    throw new Error('Invalid WAV file: buffer too small for RIFF/WAVE header.');
  }

  const view = new DataView(buffer);
  const readTag = (offset: number) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );

  if (readTag(0) !== 'RIFF' || readTag(8) !== 'WAVE') {
    throw new Error('Invalid WAV file: missing RIFF/WAVE magic header.');
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = readTag(offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyOffset = offset + 8;

    if (chunkId === 'fmt ') {
      audioFormat = view.getUint16(bodyOffset, true);
      numChannels = view.getUint16(bodyOffset + 2, true);
      sampleRate = view.getUint32(bodyOffset + 4, true);
      bitsPerSample = view.getUint16(bodyOffset + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyOffset;
      dataSize = Math.min(chunkSize, buffer.byteLength - bodyOffset);
      break;
    }

    offset = bodyOffset + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || numChannels <= 0 || sampleRate <= 0) {
    throw new Error('Invalid WAV file: missing fmt or data chunk.');
  }

  if (audioFormat !== 1 && audioFormat !== 3) {
    throw new Error(`Unsupported WAV encoding format (${audioFormat}). Only PCM (1) and IEEE Float (3) are supported.`);
  }

  const bytesPerSample = bitsPerSample / 8;
  if (![1, 2, 3, 4].includes(bytesPerSample)) {
    throw new Error(`Unsupported WAV bit depth: ${bitsPerSample}-bit.`);
  }

  const frameBytes = bytesPerSample * numChannels;
  const totalFrames = Math.floor(dataSize / frameBytes);
  const truncated = totalFrames > MAX_SAMPLES;
  const frameCount = Math.min(totalFrames, MAX_SAMPLES);

  const channels = Array.from({ length: numChannels }, () => new Float64Array(frameCount));

  for (let i = 0; i < frameCount; i++) {
    const frameBase = dataOffset + i * frameBytes;
    for (let ch = 0; ch < numChannels; ch++) {
      const pos = frameBase + ch * bytesPerSample;
      let sample = 0;

      if (audioFormat === 3 && bytesPerSample === 4) {
        sample = view.getFloat32(pos, true);
      } else if (bytesPerSample === 1) {
        sample = (view.getUint8(pos) - 128) / 128;
      } else if (bytesPerSample === 2) {
        sample = view.getInt16(pos, true) / 32768;
      } else if (bytesPerSample === 3) {
        const b0 = view.getUint8(pos);
        const b1 = view.getUint8(pos + 1);
        const b2 = view.getUint8(pos + 2);
        let val = b0 | (b1 << 8) | (b2 << 16);
        if (val & 0x800000) val |= ~0xffffff;
        sample = val / 8388608;
      } else if (bytesPerSample === 4) {
        sample = view.getInt32(pos, true) / 2147483648;
      }

      channels[ch][i] = sample;
    }
  }

  const channelNames =
    numChannels === 1
      ? ['Mono']
      : numChannels === 2
        ? ['Left', 'Right']
        : Array.from({ length: numChannels }, (_, i) => `CH${i + 1}`);

  return {
    fileName,
    format: 'wav',
    channels,
    channelNames,
    sampleRate,
    inferredSampleRate: sampleRate,
    truncated,
    totalSamples: frameCount,
  };
}
