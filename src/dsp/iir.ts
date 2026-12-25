import type { FilterMode, IirDesignResult, SosSection } from '../types/signal';

export interface IirDesignInput {
  mode: FilterMode;
  order: number;
  cutoffLowHz: number;
  cutoffHighHz: number;
  sampleRate: number;
}

const DB_FLOOR = -120;

interface Complex {
  re: number;
  im: number;
}

function cMul(a: Complex, b: Complex): Complex {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

function cDiv(a: Complex, b: Complex): Complex {
  const denom = b.re * b.re + b.im * b.im;
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
}

function cSqrt(z: Complex): Complex {
  const r = Math.hypot(z.re, z.im);
  const re = Math.sqrt(Math.max(0, 0.5 * (r + z.re)));
  const imMag = Math.sqrt(Math.max(0, 0.5 * (r - z.re)));
  return {
    re,
    im: z.im < 0 ? -imMag : imMag,
  };
}

function clampCutoffs(
  mode: FilterMode,
  cutoffLowHz: number,
  cutoffHighHz: number,
  sampleRate: number,
): { lowHz: number; highHz: number } {
  const minHz = sampleRate * 0.0005;
  const maxHz = sampleRate * 0.495;
  const lowHz = Math.max(minHz, Math.min(maxHz, cutoffLowHz));
  let highHz = Math.max(minHz, Math.min(maxHz, cutoffHighHz));

  if (mode === 'bandpass' || mode === 'bandstop') {
    const minGap = sampleRate * 0.005;
    if (highHz < lowHz + minGap) {
      highHz = Math.min(maxHz, lowHz + minGap);
    }
    const adjustedLow = Math.min(lowHz, Math.max(minHz, highHz - minGap));
    return { lowHz: adjustedLow, highHz };
  }

  return { lowHz, highHz };
}

/**
 * Solve S^2 - b*S + c = 0 where b is complex and c is real > 0.
 */
function solveComplexQuadratic(b: Complex, c: number): [Complex, Complex] {
  const bSq = cMul(b, b);
  const disc = cSqrt({ re: bSq.re - 4 * c, im: bSq.im });
  return [
    { re: 0.5 * (b.re + disc.re), im: 0.5 * (b.im + disc.im) },
    { re: 0.5 * (b.re - disc.re), im: 0.5 * (b.im - disc.im) },
  ];
}

/**
 * Designs numerically stable Butterworth IIR filters as cascaded Second-Order Sections (SOS)
 * using frequency-prewarped bilinear transform directly on analog prototype poles.
 */
export function designButterworthSos(input: IirDesignInput): IirDesignResult {
  const sampleRate = Math.max(10, input.sampleRate);
  const order = Math.max(1, Math.min(8, Math.round(input.order)));
  const { lowHz, highHz } = clampCutoffs(input.mode, input.cutoffLowHz, input.cutoffHighHz, sampleRate);

  const sections: SosSection[] = [];
  const numPairs = Math.floor(order / 2);
  const hasRealPole = order % 2 === 1;

  if (input.mode === 'lowpass' || input.mode === 'highpass') {
    const K = Math.tan((Math.PI * lowHz) / sampleRate);
    const K2 = K * K;

    for (let k = 1; k <= numPairs; k++) {
      const theta = (Math.PI * (2 * k + order - 1)) / (2 * order);
      const alpha = -2 * Math.cos(theta);
      const a0 = 1 + alpha * K + K2;
      const a1 = (2 * (K2 - 1)) / a0;
      const a2 = (1 - alpha * K + K2) / a0;

      if (input.mode === 'lowpass') {
        const b0 = K2 / a0;
        sections.push({ b0, b1: 2 * b0, b2: b0, a1, a2 });
      } else {
        const b0 = 1 / a0;
        sections.push({ b0, b1: -2 * b0, b2: b0, a1, a2 });
      }
    }

    if (hasRealPole) {
      const a0 = 1 + K;
      const a1 = (K - 1) / a0;
      if (input.mode === 'lowpass') {
        const b0 = K / a0;
        sections.push({ b0, b1: b0, b2: 0, a1, a2: 0 });
      } else {
        const b0 = 1 / a0;
        sections.push({ b0, b1: -b0, b2: 0, a1, a2: 0 });
      }
    }
  } else {
    // Bandpass / Bandstop: prewarped digital-normalized frequencies Omega = tan(pi * f / fs)
    const w1 = Math.tan((Math.PI * lowHz) / sampleRate);
    const w2 = Math.tan((Math.PI * highHz) / sampleRate);
    const B = w2 - w1;
    const w0Sq = w1 * w2;

    const pushBandBiquadFromRoot = (r: Complex) => {
      // Conjugate pair (r, conj(r)) yields S^2 + c1*S + c2
      const c1 = -2 * r.re;
      const c2 = r.re * r.re + r.im * r.im;
      const a0 = 1 + c1 + c2;
      const a1 = (2 * (c2 - 1)) / a0;
      const a2 = (1 - c1 + c2) / a0;

      if (input.mode === 'bandpass') {
        // B*S / (S^2 + c1*S + c2)
        const b0 = B / a0;
        sections.push({ b0, b1: 0, b2: -b0, a1, a2 });
      } else {
        // (S^2 + w0^2) / (S^2 + c1*S + c2)
        const b0 = (1 + w0Sq) / a0;
        const b1 = (2 * (w0Sq - 1)) / a0;
        sections.push({ b0, b1, b2: b0, a1, a2 });
      }
    };

    for (let k = 1; k <= numPairs; k++) {
      const theta = (Math.PI * (2 * k + order - 1)) / (2 * order);
      const p: Complex = { re: Math.cos(theta), im: Math.sin(theta) };

      if (input.mode === 'bandpass') {
        // S^2 - (B * p) * S + w0^2 = 0
        const [r1, r2] = solveComplexQuadratic({ re: B * p.re, im: B * p.im }, w0Sq);
        pushBandBiquadFromRoot(r1);
        pushBandBiquadFromRoot(r2);
      } else {
        // S^2 - (B / p) * S + w0^2 = 0
        const bOverP = cDiv({ re: B, im: 0 }, p);
        const [r1, r2] = solveComplexQuadratic(bOverP, w0Sq);
        pushBandBiquadFromRoot(r1);
        pushBandBiquadFromRoot(r2);
      }
    }

    if (hasRealPole) {
      // Prototype pole p = -1 -> S^2 + B*S + w0^2 = 0
      const a0 = 1 + B + w0Sq;
      const a1 = (2 * (w0Sq - 1)) / a0;
      const a2 = (1 - B + w0Sq) / a0;
      if (input.mode === 'bandpass') {
        const b0 = B / a0;
        sections.push({ b0, b1: 0, b2: -b0, a1, a2 });
      } else {
        const b0 = (1 + w0Sq) / a0;
        const b1 = (2 * (w0Sq - 1)) / a0;
        sections.push({ b0, b1, b2: b0, a1, a2 });
      }
    }
  }

  return {
    family: 'iir',
    mode: input.mode,
    order,
    sections,
    sampleRate,
    cutoffLowHz: lowHz,
    cutoffHighHz: highHz,
  };
}

/**
 * Applies cascaded Second-Order Sections using Direct Form II Transposed.
 */
export function applySos(samples: Float64Array, sections: SosSection[]): Float64Array {
  const nLen = samples.length;
  const out = new Float64Array(samples);
  if (nLen === 0 || sections.length === 0) return out;

  for (let s = 0; s < sections.length; s++) {
    const { b0, b1, b2, a1, a2 } = sections[s];
    let z1 = 0;
    let z2 = 0;
    for (let i = 0; i < nLen; i++) {
      const x = out[i];
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      out[i] = y;
    }
  }

  return out;
}

export function sosFrequencyResponseDb(
  sections: SosSection[],
  freqs: Float64Array,
  sampleRate: number,
): Float64Array {
  const out = new Float64Array(freqs.length);

  for (let i = 0; i < freqs.length; i++) {
    const omega = (2 * Math.PI * freqs[i]) / sampleRate;
    const cos1 = Math.cos(omega);
    const sin1 = Math.sin(omega);
    const cos2 = Math.cos(2 * omega);
    const sin2 = Math.sin(2 * omega);

    let magSq = 1;
    for (let s = 0; s < sections.length; s++) {
      const { b0, b1, b2, a1, a2 } = sections[s];
      const numRe = b0 + b1 * cos1 + b2 * cos2;
      const numIm = -(b1 * sin1 + b2 * sin2);
      const denRe = 1 + a1 * cos1 + a2 * cos2;
      const denIm = -(a1 * sin1 + a2 * sin2);

      const numMagSq = numRe * numRe + numIm * numIm;
      const denMagSq = denRe * denRe + denIm * denIm;
      magSq *= denMagSq > 1e-24 ? numMagSq / denMagSq : 0;
    }

    out[i] = Math.max(DB_FLOOR, 10 * Math.log10(Math.max(magSq, 1e-12)));
  }

  return out;
}
