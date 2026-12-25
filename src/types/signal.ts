export type SignalSourceKind = 'generator' | 'file' | 'serial';

export type WindowType = 'rectangular' | 'hann' | 'hamming' | 'blackman';

export type FilterFamily = 'fir' | 'iir' | 'analog' | 'spice';

export interface SpiceCircuitConfig {
  netlist: string;
  inputNode: string;
  outputNode: string;
}

export type AnalogTopology =
  | 'rc-lp'
  | 'rc-hp'
  | 'rlc-lp'
  | 'rlc-bp'
  | 'rlc-bs'
  | 'sallen-key-lp';

export interface AnalogCircuitParams {
  topology: AnalogTopology;
  rOhm: number;
  r2Ohm: number; // Used by Sallen-Key
  cFarad: number;
  c2Farad: number; // Used by Sallen-Key
  lHenry: number; // Used by RLC topologies
}

export type FilterMode = 'lowpass' | 'highpass' | 'bandpass' | 'bandstop';

export type TriggerMode = 'rising' | 'falling' | 'off';

export interface TriggerConfig {
  mode: TriggerMode;
  autoLevel: boolean;
  level: number;
}

export interface TriggerStatus {
  mode: TriggerMode;
  triggered: boolean;
  level: number;
  preTriggerFrac: number;
  subSampleOffset: number;
}

export type CodegenLanguage = 'c' | 'cmsis' | 'python' | 'matlab';

export type SerialProtocol = 'firewater' | 'justfloat';

export type FftScale = 'db' | 'linear';

export interface FftConfig {
  size: number;
  window: WindowType;
  scale: FftScale;
  showPeaks: boolean;
  showFilterResponse: boolean;
}

export interface FilterConfig {
  enabled: boolean;
  family: FilterFamily;
  mode: FilterMode;
  order: number;
  cutoffLowHz: number;
  cutoffHighHz: number;
  window: WindowType;
  analog: AnalogCircuitParams;
  spice: SpiceCircuitConfig;
}

export interface SosSection {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface FirDesignResult {
  family: 'fir';
  mode: FilterMode;
  order: number;
  taps: Float64Array;
  sampleRate: number;
  cutoffLowHz: number;
  cutoffHighHz: number;
  window: WindowType;
}

export interface IirDesignResult {
  family: 'iir';
  mode: FilterMode;
  order: number;
  sections: SosSection[];
  sampleRate: number;
  cutoffLowHz: number;
  cutoffHighHz: number;
}

export interface AnalogDesignResult {
  family: 'analog';
  topology: AnalogTopology;
  mode: FilterMode;
  order: number;
  sections: SosSection[];
  sampleRate: number;
  cutoffLowHz: number;
  cutoffHighHz: number;
  fcHz: number;
  qFactor: number | null;
  bandwidthHz: number | null;
  params: AnalogCircuitParams;
}

export interface SpiceDesignResult {
  family: 'spice';
  mode: FilterMode;
  order: number;
  sampleRate: number;
  cutoffLowHz: number;
  cutoffHighHz: number;
  title: string;
  netlist: string;
  inputNode: string;
  outputNode: string;
  nodeCount: number;
  elementCount: number;
  error: string | null;
}

export type FilterDesignResult =
  | FirDesignResult
  | IirDesignResult
  | AnalogDesignResult
  | SpiceDesignResult;

export interface SpectrumPeak {
  bin: number;
  freqHz: number;
  magDb: number;
  magLinear: number;
}

export interface SignalMetrics {
  min: number;
  max: number;
  vpp: number;
  rms: number;
  dc: number;
  dominantFreqHz: number;
  snrDb: number | null;
}

export interface DspRequest {
  id: number;
  samples: Float64Array;
  sampleRate: number;
  fft: FftConfig;
  filter: FilterConfig;
  trigger?: TriggerConfig;
}

export interface DspResponse {
  id: number;
  sampleRate: number;
  rawSamples: Float64Array;
  filteredSamples: Float64Array | null;
  triggerStatus: TriggerStatus | null;
  freqs: Float64Array;
  rawMagDb: Float64Array;
  rawMagLinear: Float64Array;
  filteredMagDb: Float64Array | null;
  filteredMagLinear: Float64Array | null;
  filterResponseDb: Float64Array | null;
  rawPeaks: SpectrumPeak[];
  filteredPeaks: SpectrumPeak[] | null;
  rawMetrics: SignalMetrics;
  filteredMetrics: SignalMetrics | null;
  design: FilterDesignResult | null;
  computeMs: number;
}
