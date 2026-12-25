# DSPForge

**Browser-native Oscilloscope, Real-time FFT Spectrum Analyzer & Production Filter Code Generator.**

[English](./README.md) · [简体中文](./README_ZH.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-22d3ee.svg)](https://sxy2150.github.io/DSPForge/)
[![Build & Deploy](https://img.shields.io/badge/CI-Vitest%20%2B%20Pages-34d399.svg)](./.github/workflows/deploy.yml)

![DSPForge Interactive Demo](./docs/assets/demo.gif)

DSPForge brings the essential workflow of MATLAB Signal Analyzer and embedded serial plotters straight into your browser — **zero installation, 100% local computation, zero backend cost**.

Inspect raw waveforms from a built-in signal generator, `.csv`/`.wav` recordings, or a live microcontroller over **WebSerial**, design FIR/IIR filters interactively while watching time & frequency domains update at 60 FPS, and export production-ready **STM32 CMSIS-DSP**, **Pure C99**, **Python**, or **MATLAB** code in one click.

---

## Highlights

- **Zero-Hardware Instant Playground** — Launches with live multi-tone + noise + 50 Hz hum + linear chirp presets so anyone can test filtering in 3 seconds.
- **High-Performance Scope (`ScopeCanvas`)** — Min-Max pixel-column decimation renders up to 1,000,000 samples smoothly at 60 FPS without dropping 1-sample glitch spikes; supports wheel zoom, drag pan, double-click reset, and interactive **Dual Cursors (A/B)** ($\Delta t$, $1/\Delta t$, $\Delta f$).
- **Calibrated Radix-2 FFT** — Coherent-gain normalized magnitude spectrum (Rectangular, Hann, Hamming, Blackman), dB / Linear toggle, sub-bin parabolic Top-3 peak detection, and ideal filter $|H(f)|$ overlay.
- **Numerically Stable Filter Designer**:
  - **IIR Butterworth SOS**: Analog prototype poles + frequency-prewarped bilinear transform into cascaded Direct Form II Transposed biquads (orders 1–8; stable even at 50 Hz / 48 kHz).
  - **FIR Windowed-Sinc**: Lowpass, Highpass, Bandpass, Bandstop with Type I linear-phase parity enforcement and passband normalization.
- **One-Click Production Code Export**:
  - **STM32 / ARM CMSIS-DSP** (`arm_biquad_cascade_df2T_f32` with CMSIS negated `a1, a2` convention & time-reversed `arm_fir_f32` taps)
  - **Pure C99** (zero external dependencies, single header drop-in)
  - **Python** (`numpy` + `scipy.signal`)
  - **MATLAB** (`sosfilt` / `filter` + `freqz`)
- **Hardware-Ready WebSerial** — Connects directly to STM32 / ESP32 / Arduino in Chrome or Edge, supporting both **VOFA+ FireWater (CSV text)** and **VOFA+ JustFloat (binary float32 LE + `00 00 80 7F` tail)**.
- **Bilingual UI** — Instant `EN / 中文` toggle in the top bar.

---

## Quick Start

```bash
git clone https://github.com/Sxy2150/DSPForge.git
cd DSPForge
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
```

---

## STM32 / MCU WebSerial Quick Snippet

### Option 1: FireWater (Text CSV)
```c
// Send 2 channels at your sampling rate
printf("%.4f,%.4f\n", adc_raw_voltage, filtered_voltage);
```

### Option 2: VOFA+ JustFloat (High-Speed Binary)
```c
float frame[2] = { adc_raw_voltage, filtered_voltage };
const uint8_t tail[4] = { 0x00, 0x00, 0x80, 0x7F };
HAL_UART_Transmit(&huart1, (uint8_t *)frame, sizeof(frame), 10);
HAL_UART_Transmit(&huart1, (uint8_t *)tail, sizeof(tail), 10);
```

---

## Architecture

```text
src/
├── dsp/          # Pure TypeScript DSP kernel (FFT, FIR, Butterworth SOS, metrics, codegen)
├── workers/      # Off-main-thread DSP Web Worker (latest-frame-wins throttling)
├── sources/      # Signal generator, CSV/WAV parser, WebSerial FireWater/JustFloat, RingBuffer
├── canvas/       # Imperative HiDPI Canvas2D oscilloscope + Min-Max decimation
├── i18n/         # English & Chinese localization
└── components/   # Dark precision-instrument React UI & Code Export Drawer
```

---

## Contributing

Contributions are welcome! All math kernels in `src/dsp/` are pure TypeScript functions backed by Vitest numerical accuracy suites (`tests/dsp/`). Ideas for v0.2:
- Rust/WASM optional accelerator backend for `src/dsp/`
- 2D STFT Spectrogram waterfall view
- Interactive Z-plane pole-zero editor
- Hardware rising/falling edge trigger mode

## License

[MIT](./LICENSE) © 2026 Sxy2150
