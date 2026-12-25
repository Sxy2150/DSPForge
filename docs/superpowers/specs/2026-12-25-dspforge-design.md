# DSPForge v0.1 Design Specification

**Date:** 2026-12-25  
**Target Directory:** `D:\Astm32\FFT`  
**Tagline:** Browser-native Oscilloscope, Real-time FFT & Filter Code Generator

---

## 1. Goals & Scope

DSPForge is a zero-install, browser-native signal analysis workbench and filter code generator aimed at embedded engineers (STM32/ESP32/Arduino), DSP learners, and signal-processing developers.

### In Scope (v0.1)
1. **Multi-source Signal Input**
   - Built-in real-time **Signal Generator** (runs immediately on page load with zero setup): composite multi-tone sine waves, adjustable white noise, one-click 50/60 Hz mains hum injection, and linear Chirp mode.
   - **File Import**: Drag-and-drop `.csv` (auto-delimiter, optional header, channel selector) and uncompressed PCM `.wav` (8/16/24/32-bit, mono/stereo channel selector).
   - **WebSerial Hardware Stream**: Direct Chromium browser connection to microcontrollers over serial port with configurable baud rate, supporting text CSV/FireWater frames and binary VOFA+ JustFloat (`float32` LE + `00 00 80 7F` tail) frames into a bounded ring buffer.
2. **High-Performance Dual-Domain Visualization**
   - **Time-Domain Oscilloscope**: Simultaneous overlay of raw signal and filtered signal, 60 FPS pan/zoom via Min-Max pixel-column decimation, dual interactive cursors ($\Delta t$, $1/\Delta t$, $\Delta y$), and live measurements ($V_{pp}$, RMS, DC offset, dominant frequency).
   - **Frequency-Domain Spectrum Analyzer**: Radix-2 FFT with selectable sizes (256 to 16384), window functions (Rectangular, Hann, Hamming, Blackman) with coherent gain normalization, dB / Linear scale toggle, Top-3 peak markers, dual frequency cursors ($\Delta f$), and ideal filter magnitude response overlay.
3. **Interactive Filter Designer**
   - Real-time enable/bypass toggle.
   - **FIR (Windowed-Sinc)**: Lowpass, Highpass, Bandpass, Bandstop; configurable order (odd-order enforced for HP/BS to guarantee Type I linear phase) and window type; passband gain normalized.
   - **IIR (Butterworth SOS)**: Lowpass, Highpass, Bandpass, Bandstop; orders 1–8 designed via analog prototype poles + frequency-prewarped bilinear transform into cascaded Second-Order Sections (Direct Form II Transposed) for numerical stability.
4. **Production Code Export**
   - Live-updating code drawer generating ready-to-use filter implementations and coefficients in:
     - **Pure C (C99, zero external dependencies)**
     - **STM32 ARM CMSIS-DSP** (`arm_fir_f32` / `arm_biquad_cascade_df2T_f32`)
     - **Python (`scipy.signal` + `numpy`)**
     - **MATLAB**
   - One-click copy and file download (`.h`, `.py`, `.m`).
5. **Bilingual UI & Open-Source Polish**
   - English default UI with instant top-bar `EN / 中文` toggle.
   - Dark precision-instrument aesthetic (inspired by Saleae Logic 2 / Teenage Engineering).
   - Static build deployable directly to GitHub Pages / Cloudflare Pages with zero backend.

### Out of Scope (Deferred to v0.2+)
- Rust/WASM DSP backend (interface in `src/dsp/` is kept pure and swappable for v0.2).
- 2D STFT Spectrogram waterfall view and Z-plane interactive pole-zero dragging.
- Hardware triggering with pre-trigger capture buffer and session URL sharing.

---

## 2. System Architecture & Module Boundaries

Strict separation between pure math (`src/dsp`), asynchronous execution (`src/workers`), input acquisition (`src/sources`), imperative Canvas2D rendering (`src/canvas`), and low-frequency React UI (`src/components`).

```text
D:\Astm32\FFT\
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── docs/superpowers/specs/
│   └── 2026-12-25-dspforge-design.md
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── types/
    │   └── signal.ts          # Shared interfaces: SignalFrame, FilterConfig, FftConfig, DspResult
    ├── dsp/                   # Pure, side-effect-free TypeScript DSP kernel
    │   ├── windows.ts         # Rectangular, Hann, Hamming, Blackman + coherent gain
    │   ├── fft.ts             # Radix-2 Cooley-Tukey FFT, magnitude/dB spectrum, peak finder
    │   ├── fir.ts             # Windowed-Sinc FIR designer (LP/HP/BP/BS) + applyFir + freqResponse
    │   ├── iir.ts             # Butterworth SOS designer (LP/HP/BP/BS) + applySos + freqResponse
    │   ├── metrics.ts         # Vpp, RMS, DC, dominant frequency, SNR estimation
    │   ├── pipeline.ts        # Combines filter + FFT + frequency response + metrics for a frame
    │   └── codegen.ts         # Pure C, STM32 CMSIS-DSP, Python, MATLAB code generators
    ├── workers/
    │   └── dsp.worker.ts      # Off-main-thread DSP execution with latest-frame-wins throttling
    ├── sources/
    │   ├── ringBuffer.ts      # Fixed-capacity Float64 ring buffer for streaming sources
    │   ├── generator.ts       # Deterministic & live-scrolling synthetic signal generator
    │   ├── fileParser.ts      # CSV parser + RIFF WAV PCM (8/16/24/32-bit) parser
    │   └── serial.ts          # WebSerial manager (FireWater CSV + JustFloat binary decoder)
    ├── canvas/
    │   ├── decimate.ts        # Min-Max pixel-column decimation preserving transient spikes
    │   └── ScopeCanvas.ts     # Imperative high-DPI Canvas2D renderer (zoom, pan, dual cursors, overlays)
    ├── i18n/
    │   ├── locales.ts         # Complete EN & ZH string dictionary
    │   └── I18nContext.tsx    # React context + useI18n hook
    └── components/
        ├── TopBar.tsx         # Brand, source tabs, Run/Hold, fs badge, Export trigger, EN/中文
        ├── Sidebar.tsx        # Collapsible inspector housing Source, FFT, and Filter cards
        ├── SourcePanel.tsx    # Generator sliders, File dropzone, WebSerial controls
        ├── FftPanel.tsx       # FFT size, window, scale, peak marker toggles
        ├── FilterPanel.tsx    # Enable toggle, FIR/IIR selector, response mode, order, cutoffs
        ├── MetricsBar.tsx     # Monospace telemetry strip (Vpp, RMS, DC, Peak Hz, Cursor deltas)
        ├── Viewport.tsx       # Split-pane Time & Frequency ScopeCanvas host
        └── CodeExportDrawer.tsx # Slide-over drawer with language tabs, syntax preview, copy & download
```

---

## 3. Core Data Contracts & Data Flow

### Shared Types (`src/types/signal.ts`)
- `SignalSourceKind = 'generator' | 'file' | 'serial'`
- `WindowType = 'rectangular' | 'hann' | 'hamming' | 'blackman'`
- `FilterFamily = 'fir' | 'iir'`
- `FilterMode = 'lowpass' | 'highpass' | 'bandpass' | 'bandstop'`
- `SosSection = { b0: number; b1: number; b2: number; a1: number; a2: number }` (normalized with `a0 = 1`)
- `FilterDesignResult`:
  - For FIR: `{ family: 'fir'; taps: Float64Array; order: number }`
  - For IIR: `{ family: 'iir'; sections: SosSection[]; order: number }`
- `DspRequest`: `{ id: number; samples: Float64Array; sampleRate: number; fft: FftConfig; filter: FilterConfig }`
- `DspResponse`:
  - `id: number`
  - `rawSamples: Float64Array`
  - `filteredSamples: Float64Array | null`
  - `freqs: Float64Array`
  - `rawMagDb: Float64Array`
  - `rawMagLinear: Float64Array`
  - `filteredMagDb: Float64Array | null`
  - `filteredMagLinear: Float64Array | null`
  - `filterResponseDb: Float64Array | null` (evaluated at `freqs` for overlay)
  - `peaks: Array<{ freqHz: number; magDb: number; magLinear: number }>`
  - `rawMetrics: SignalMetrics`
  - `filteredMetrics: SignalMetrics | null`
  - `design: FilterDesignResult | null`

### Runtime Data Flow (Zero React Render Bottleneck)
1. **Acquisition**: Active `SignalSource` produces a `Float64Array` frame (`rawSamples`) and `sampleRate`.
   - In `generator` mode (Run): `requestAnimationFrame` advances phase and generates the current display window (default 4096 samples at 10,000 Hz) at ~30–60 Hz.
   - In `file` mode: full channel samples (up to 1,000,000 samples) are parsed once; re-computation triggers only when filter/FFT config changes.
   - In `serial` mode: incoming chunks push into `RingBuffer` (default 8192 samples); display ticks read the latest snapshot at ~30 Hz.
2. **Off-Main-Thread Compute**: A `DspWorkerClient` wraps `dsp.worker.ts` with a **single-slot pending queue** (`latest-frame-wins`): if the worker is busy when a new live frame arrives, the queued pending frame is overwritten rather than piling up latency.
3. **Direct Canvas Rendering**: When `DspResponse` returns, `Viewport` pushes buffers directly into the imperative `ScopeCanvas` instances via refs and calls `render()`. React state only updates throttled numeric telemetry (`MetricsBar` at ~10 Hz) and the filter design object when filter parameters change.

---

## 4. DSP Mathematics & Codegen Specifications

### 4.1 FFT & Spectrum (`src/dsp/fft.ts`, `src/dsp/windows.ts`)
- Input segment of length $N \in \{256, 512, 1024, 2048, 4096, 8192, 16384\}$ (zero-padded if input is shorter; trailing $N$ samples taken if longer).
- Apply window $w[n]$ with coherent gain $G_c = \frac{1}{N} \sum_{n=0}^{N-1} w[n]$.
- Iterative in-place Radix-2 Cooley-Tukey FFT.
- Single-sided magnitude spectrum ($k = 0 \dots N/2$):
  - DC ($k=0$) and Nyquist ($k=N/2$): $A[k] = \frac{|X[k]|}{N \cdot G_c}$
  - Positive bins ($1 \le k < N/2$): $A[k] = \frac{2 |X[k]|}{N \cdot G_c}$
  - Decibel scale: $A_{\text{dB}}[k] = 20 \log_{10}(\max(A[k], 10^{-12}))$ (clamped floor at `-120 dB` for display).
- Peak finder: local maxima with parabolic interpolation around bin $k$ for sub-bin frequency precision; returns Top-3 peaks separated by at least 3 bins.

### 4.2 Windowed-Sinc FIR (`src/dsp/fir.ts`)
- Parameters: `order` ($M \in [8, 255]$), `mode` (`LP/HP/BP/BS`), `cutoffLowHz`, `cutoffHighHz`, `sampleRate`, `window`.
- For `highpass` and `bandstop`, odd orders are incremented by 1 (making tap count $M+1$ odd, Type I linear-phase FIR) so Nyquist response is not forced to zero.
- Ideal impulse response $h_d[n]$ shifted by $M/2$, multiplied by selected window $w[n]$.
- Gain normalization:
  - Lowpass & Bandstop: normalize so DC response $\sum h[n] = 1$.
  - Highpass: normalize so Nyquist response $\sum (-1)^n h[n] = 1$.
  - Bandpass: normalize so center frequency $\omega_0 = \pi (f_{\text{low}} + f_{\text{high}}) / f_s$ response $|H(e^{j\omega_0})| = 1$.
- Frequency response $H(e^{j\omega})$ evaluated directly from taps for exact magnitude curve overlay.

### 4.3 Butterworth IIR via Cascaded SOS (`src/dsp/iir.ts`)
- Parameters: `order` ($N \in [1, 8]$), `mode` (`LP/HP/BP/BS`), `cutoffLowHz`, `cutoffHighHz`, `sampleRate`.
- **Analog lowpass prototype poles**: $s_k = \exp\left(j \pi \frac{2k + N - 1}{2N}\right)$ for $k = 1 \dots N$ (left half-plane).
- **Frequency pre-warping**: $\Omega = 2 f_s \tan(\pi f_c / f_s)$ to compensate bilinear warping so `-3.01 dB` lands accurately at $f_c$.
- **Analog frequency transformation** (per pole/conjugate pair, directly yielding 1st/2nd-order sections):
  - LP: $s \to s / \Omega_c$
  - HP: $s \to \Omega_c / s$
  - BP: $s \to \frac{s^2 + \Omega_0^2}{B s}$ where $\Omega_0 = \sqrt{\Omega_1 \Omega_2}$, $B = \Omega_2 - \Omega_1$ (produces $N$ second-order sections)
  - BS: $s \to \frac{B s}{s^2 + \Omega_0^2}$ (produces $N$ second-order sections)
- **Bilinear transform**: $s = 2 f_s \frac{1 - z^{-1}}{1 + z^{-1}}$, mapped into normalized biquad sections `[b0, b1, b2, a1, a2]` (`a0 = 1`).
- **Execution**: Direct Form II Transposed per section, cascaded in series.
- **Frequency response**: Product of individual SOS transfer functions $H(e^{j\omega}) = \prod_i H_i(e^{j\omega})$.

### 4.4 Code Generator (`src/dsp/codegen.ts`)
Generates clean, self-contained, immediately runnable code with header metadata (filter family, mode, order, sample rate, cutoff frequencies, generated by DSPForge) and 10-digit precision coefficients:
1. **Pure C (C99)**: Complete header-style snippet with `const float` coefficients, struct state, `dspforge_filter_init()`, and `dspforge_filter_step(float x)` (circular buffer for FIR; DF2T biquad cascade for IIR).
2. **STM32 CMSIS-DSP**: Ready for ARM Cortex-M4/M7 (`arm_math.h`):
   - FIR: time-reversed `firCoeffs32[]`, `arm_fir_instance_f32`, `arm_fir_init_f32()`, `arm_fir_f32()`.
   - IIR: packed 5-coeff-per-stage `biquadCoeffs32[]` with **negated `a1, a2`** per CMSIS-DSP convention (`{b0, b1, b2, -a1, -a2}`), `arm_biquad_cascade_df2T_instance_f32`, `arm_biquad_cascade_df2T_init_f32()`, `arm_biquad_cascade_df2T_f32()`.
3. **Python**: Uses `numpy` and `scipy.signal` (`lfilter` for FIR, `sosfilt` for IIR) with embedded exact coefficients so users get bit-identical behavior without re-deriving.
4. **MATLAB**: Uses `filter(b, 1, x)` for FIR and `sosfilt(sos, x)` / `freqz` visualization block for IIR.

---

## 5. Multi-Source Input & Canvas Rendering

### 5.1 Signal Sources
- **Generator (`src/sources/generator.ts`)**:
  - Presets: `Noisy Dual-Tone (100Hz + 850Hz + Noise)` (default on startup so the user immediately sees meaningful peaks and filter impact), `50Hz Mains Hum + Sensor Signal`, `Linear Chirp Sweep`.
  - Sliders: Sample rate (1 kHz – 48 kHz), Tone 1 & Tone 2 frequency/amplitude, Noise amplitude, 50 Hz hum toggle.
- **File Parser (`src/sources/fileParser.ts`)**:
  - **CSV**: Auto-detects comma/semicolon/tab/whitespace separator, detects optional text header row, parses multi-column numeric data, lets user pick target channel and override sample rate (auto-infers $f_s$ if column 0 is monotonic time). Truncates gracefully with warning banner above 1,000,000 samples.
  - **WAV**: Binary `DataView` RIFF/WAVE parser supporting PCM 8-bit unsigned, 16-bit signed, 24-bit signed, and 32-bit IEEE float, reading exact `sampleRate` from `fmt ` chunk and normalizing to `[-1, 1]`.
- **WebSerial (`src/sources/serial.ts`)**:
  - Feature detection: checks `'serial' in navigator`; displays clear non-blocking hint in unsupported browsers without affecting Generator/File modes.
  - Protocol modes:
    1. `FireWater (CSV Text)`: parses newline-delimited comma-separated floats (ignoring optional `prefix:` labels like `ch0:1.23,4.56`).
    2. `JustFloat (Binary)`: scans incoming byte stream for 4-byte tail `0x00 0x00 0x80 0x7F` and decodes preceding little-endian `float32` channels.
  - Fault tolerance: malformed lines/packets increment a visible `droppedFrames` counter and never throw uncaught exceptions; serial disconnect cleanly resets state to disconnected with user notice.

### 5.2 Min-Max Decimation & Oscilloscope Canvas (`src/canvas/`)
- **Min-Max Decimation (`decimate.ts`)**: When visible sample count $N_{\text{vis}}$ exceeds `2 * canvasPixelWidth`, divides visible range into `pixelWidth` buckets and emits `(min, max)` per bucket. This guarantees $O(N_{\text{vis}})$ single-pass speed and preserves 1-sample glitch spikes that naive step-skipping drops.
- **Interactions (`ScopeCanvas.ts`)**:
  - Mouse wheel: horizontal zoom anchored around cursor X position.
  - Drag: pan horizontally (clamped to data bounds).
  - Double-click: reset zoom/pan to fit full window.
  - Cursor toggle (`Cursors A/B`): draggable vertical dashed lines showing exact readout at A, B, and $\Delta$ (`dt`, `1/dt` Hz in time domain; `df` Hz, `dMag` dB in frequency domain).
  - `ResizeObserver` + `devicePixelRatio` scaling for razor-sharp HiDPI rendering.

---

## 6. Parameter Constraints, Error Handling & Verification

### Parameter Guardrails
- Sample rate $f_s \in [10, 1\,000\,000]$ Hz.
- Cutoff frequencies strictly clamped to $[0.001 f_s,\; 0.495 f_s]$.
- For Bandpass/Bandstop, enforce `cutoffHighHz >= cutoffLowHz + 0.005 * sampleRate`.

### Verification Strategy (Vitest)
All numerical and parsing modules will be verified with automated unit tests (`npm test`):
1. **FFT Accuracy**: Pure 1000 Hz, 1.0 V sine wave at $f_s = 16384$ Hz produces peak at $1000 \pm 1$ Hz with amplitude $1.0 \pm 0.02$ across Rectangular, Hann, Hamming, and Blackman windows.
2. **Butterworth SOS Accuracy**: For LP/HP/BP/BS (orders 2, 4, 6), verify gain at cutoff $f_c$ is $-3.01 \pm 0.15\text{ dB}$, passband gain $\approx 0\text{ dB}$, and stopband attenuation matches expected $-20N\text{ dB/decade}$ slope; verify impulse response decays to 0 (stability).
3. **FIR Accuracy**: Verify DC/Nyquist/center-band gain normalization ($\approx 0\text{ dB}$), symmetry of impulse response, and stopband suppression on filtered two-tone test signals.
4. **Codegen Integrity**: Verify generated Pure C, CMSIS-DSP (including negated `a1, a2` sign convention for `arm_biquad_cascade_df2T_f32`), Python, and MATLAB outputs include exact section/tap counts and valid syntax structures.
5. **Decimation & Parsers**: Verify `decimateMinMax` preserves an injected single-sample spike inside a 100,000-sample array; verify CSV delimiter/header detection and synthetic 16-bit PCM WAV decoding; verify JustFloat binary frame framing with partial/fragmented chunks.
6. **Production Build & Manual UI Verification**: `npm run build` passes with zero TypeScript errors, and live app runs cleanly in dev preview.
