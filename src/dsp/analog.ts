import type {
  AnalogCircuitParams,
  AnalogDesignResult,
  AnalogTopology,
  FilterMode,
  SosSection,
} from '../types/signal';

interface AnalogTransferPoly {
  // H(s) = (b2*s^2 + b1*s + b0) / (a2*s^2 + a1*s + a0)
  b2: number;
  b1: number;
  b0: number;
  a2: number;
  a1: number;
  a0: number;
  order: 1 | 2;
  mode: FilterMode;
  fcHz: number;
  qFactor: number | null;
  bandwidthHz: number | null;
}

/**
 * Frequency-prewarped bilinear transform s = c * (1 - z^-1)/(1 + z^-1)
 * with c = w0 / tan(pi * f0 / fs) so the exact resonant/cutoff frequency f0
 * lands precisely on f0 in the digital domain without bilinear warping shift.
 */
function bilinearToSos(poly: AnalogTransferPoly, sampleRate: number): SosSection {
  const fs = Math.max(10, sampleRate);
  let c = 2 * fs;
  if (poly.fcHz > 0 && poly.fcHz < fs * 0.495) {
    const tanVal = Math.tan((Math.PI * poly.fcHz) / fs);
    if (tanVal > 1e-12) {
      c = (2 * Math.PI * poly.fcHz) / tanVal;
    }
  }

  if (poly.order === 1) {
    // H(s) = (b1*s + b0) / (a1*s + a0)
    const num0 = poly.b1 * c + poly.b0;
    const num1 = poly.b0 - poly.b1 * c;
    const den0 = poly.a1 * c + poly.a0;
    const den1 = poly.a0 - poly.a1 * c;
    return {
      b0: num0 / den0,
      b1: num1 / den0,
      b2: 0,
      a1: den1 / den0,
      a2: 0,
    };
  }

  // 2nd order: H(s) = (b2*s^2 + b1*s + b0) / (a2*s^2 + a1*s + a0)
  const c2 = c * c;
  const num0 = poly.b2 * c2 + poly.b1 * c + poly.b0;
  const num1 = 2 * poly.b0 - 2 * poly.b2 * c2;
  const num2 = poly.b2 * c2 - poly.b1 * c + poly.b0;

  const den0 = poly.a2 * c2 + poly.a1 * c + poly.a0;
  const den1 = 2 * poly.a0 - 2 * poly.a2 * c2;
  const den2 = poly.a2 * c2 - poly.a1 * c + poly.a0;

  return {
    b0: num0 / den0,
    b1: num1 / den0,
    b2: num2 / den0,
    a1: den1 / den0,
    a2: den2 / den0,
  };
}

export function buildAnalogTransfer(params: AnalogCircuitParams): AnalogTransferPoly {
  const R = Math.max(1e-3, params.rOhm);
  const R2 = Math.max(1e-3, params.r2Ohm);
  const C = Math.max(1e-15, params.cFarad);
  const C2 = Math.max(1e-15, params.c2Farad);
  const L = Math.max(1e-12, params.lHenry);

  switch (params.topology) {
    case 'rc-lp': {
      const rc = R * C;
      const fcHz = 1 / (2 * Math.PI * rc);
      return {
        b2: 0,
        b1: 0,
        b0: 1,
        a2: 0,
        a1: rc,
        a0: 1,
        order: 1,
        mode: 'lowpass',
        fcHz,
        qFactor: null,
        bandwidthHz: null,
      };
    }
    case 'rc-hp': {
      const rc = R * C;
      const fcHz = 1 / (2 * Math.PI * rc);
      return {
        b2: 0,
        b1: rc,
        b0: 0,
        a2: 0,
        a1: rc,
        a0: 1,
        order: 1,
        mode: 'highpass',
        fcHz,
        qFactor: null,
        bandwidthHz: null,
      };
    }
    case 'rlc-lp': {
      const lc = L * C;
      const rc = R * C;
      const fcHz = 1 / (2 * Math.PI * Math.sqrt(lc));
      const qFactor = (1 / R) * Math.sqrt(L / C);
      return {
        b2: 0,
        b1: 0,
        b0: 1,
        a2: lc,
        a1: rc,
        a0: 1,
        order: 2,
        mode: 'lowpass',
        fcHz,
        qFactor,
        bandwidthHz: fcHz / qFactor,
      };
    }
    case 'rlc-bp': {
      const lc = L * C;
      const rc = R * C;
      const fcHz = 1 / (2 * Math.PI * Math.sqrt(lc));
      const qFactor = (1 / R) * Math.sqrt(L / C);
      return {
        b2: 0,
        b1: rc,
        b0: 0,
        a2: lc,
        a1: rc,
        a0: 1,
        order: 2,
        mode: 'bandpass',
        fcHz,
        qFactor,
        bandwidthHz: fcHz / qFactor,
      };
    }
    case 'rlc-bs': {
      const lc = L * C;
      const rc = R * C;
      const fcHz = 1 / (2 * Math.PI * Math.sqrt(lc));
      const qFactor = (1 / R) * Math.sqrt(L / C);
      return {
        b2: lc,
        b1: 0,
        b0: 1,
        a2: lc,
        a1: rc,
        a0: 1,
        order: 2,
        mode: 'bandstop',
        fcHz,
        qFactor,
        bandwidthHz: fcHz / qFactor,
      };
    }
    case 'sallen-key-lp': {
      // Unity-gain Sallen-Key: H(s) = 1 / (R1*R2*C1*C2*s^2 + (R1+R2)*C2*s + 1)
      const a2 = R * R2 * C * C2;
      const a1 = (R + R2) * C2;
      const fcHz = 1 / (2 * Math.PI * Math.sqrt(a2));
      const qFactor = Math.sqrt(a2) / a1;
      return {
        b2: 0,
        b1: 0,
        b0: 1,
        a2,
        a1,
        a0: 1,
        order: 2,
        mode: 'lowpass',
        fcHz,
        qFactor,
        bandwidthHz: fcHz / qFactor,
      };
    }
  }
}

export function designAnalogCircuit(
  params: AnalogCircuitParams,
  sampleRate: number,
): AnalogDesignResult {
  const poly = buildAnalogTransfer(params);
  const section = bilinearToSos(poly, sampleRate);
  const bw = poly.bandwidthHz ?? 0;
  const lowHz =
    poly.mode === 'bandpass' || poly.mode === 'bandstop'
      ? Math.max(1, poly.fcHz - bw / 2)
      : poly.fcHz;
  const highHz =
    poly.mode === 'bandpass' || poly.mode === 'bandstop'
      ? poly.fcHz + bw / 2
      : poly.fcHz;

  return {
    family: 'analog',
    topology: params.topology,
    mode: poly.mode,
    order: poly.order,
    sections: [section],
    sampleRate,
    cutoffLowHz: lowHz,
    cutoffHighHz: highHz,
    fcHz: poly.fcHz,
    qFactor: poly.qFactor,
    bandwidthHz: poly.bandwidthHz,
    params: { ...params },
  };
}

/**
 * Generates realistic physical R / L / C component values tuned to ~10% of sampleRate
 * so users immediately see meaningful filtering across both audio (kHz) and RF (MHz) rates.
 */
export function suggestAnalogParams(
  topology: AnalogTopology,
  sampleRate: number,
): AnalogCircuitParams {
  const targetHz = Math.max(20, sampleRate * 0.1);
  const omega = 2 * Math.PI * targetHz;

  // Choose realistic resistor scale (lower R at MHz to keep C/L physically realistic)
  const rOhm = sampleRate >= 5_000_000 ? 50 : sampleRate >= 200_000 ? 500 : 1_000;

  if (topology === 'rc-lp' || topology === 'rc-hp') {
    const cFarad = 1 / (omega * rOhm);
    return {
      topology,
      rOhm,
      r2Ohm: rOhm,
      cFarad,
      c2Farad: cFarad / 2,
      lHenry: 1e-3,
    };
  }

  if (topology === 'sallen-key-lp') {
    // Butterworth Q = 0.7071 when R1 = R2 = R and C1 = 2 * C2
    const c2Farad = 1 / (Math.SQRT2 * omega * rOhm);
    const cFarad = 2 * c2Farad;
    return {
      topology,
      rOhm,
      r2Ohm: rOhm,
      cFarad,
      c2Farad,
      lHenry: 1e-3,
    };
  }

  // RLC topologies: target Q = 2.5 for BP/BS (sharp visible resonance), Q = 1.2 for LP (visible slight peaking)
  const targetQ = topology === 'rlc-lp' ? 1.2 : 2.5;
  const lHenry = (targetQ * rOhm) / omega;
  const cFarad = 1 / (omega * omega * lHenry);
  return {
    topology,
    rOhm,
    r2Ohm: rOhm,
    cFarad,
    c2Farad: cFarad / 2,
    lHenry,
  };
}
