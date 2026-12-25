# DSPForge `v0.2.0`

**Browser-native Bench Signal Generator, Oscilloscope, Real-time FFT, Analog & SPICE Circuit Simulator, and Production Filter Code Generator.**

[English](./README.md) · [简体中文](./README_ZH.md) · [Live Demo ↗](https://sxy2150.github.io/DSPForge/)

[![Version](https://img.shields.io/badge/Version-v0.2.0-cyan.svg)](https://github.com/Sxy2150/DSPForge/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-22d3ee.svg)](https://sxy2150.github.io/DSPForge/)
[![CI](https://img.shields.io/badge/CI-Vitest%20%2B%20Pages-34d399.svg)](./.github/workflows/deploy.yml)

![DSPForge Interactive Demo](./docs/assets/demo.gif)

DSPForge combines a **100 MHz bench arbitrary function generator**, **60 FPS oscilloscope**, **calibrated FFT spectrum analyzer**, **parametric analog & SPICE circuit simulator**, and **STM32/C/Python/MATLAB filter code generator** directly inside your browser — **zero installation, 100% local computation, zero backend cost**.

---

## Gallery

| Standard AM Modulation (`8 kHz / 250 Hz / 75%`) | Wideband FM & Carson's Bandwidth (`β = 100`) |
| :---: | :---: |
| ![AM Modulation](./docs/assets/am-modulation.png) | ![FM Modulation](./docs/assets/fm-modulation.png) |
| **Parametric Analog RLC Circuit + Live SVG Schematic** | **Custom SPICE Netlist MNA Solver (3rd-Order LC Pi)** |
| ![Analog RLC Circuit](./docs/assets/analog-rlc.png) | ![SPICE MNA Solver](./docs/assets/spice-mna.png) |

---

## What's New in `v0.2.0`

- **Browser-Native SPICE Netlist Import & MNA Solver** — Paste or import `.cir / .sp / .net` linear SPICE circuits (LTspice / Multisim / KiCad compatible: `R`, `C`, `L`, `V`, `E` op-amp with `p/n/u/m/k/meg` suffixes). Runs **pre-factored LU Trapezoidal MNA transient filtering** and **exact Complex MNA AC response** at 60 FPS, with live node probing (`V(n1)`, `V(out)`, etc.) and 3 built-in templates (3rd-order RF LC Pi, Twin-T 50 Hz Notch, Active Op-Amp Sallen-Key).
- **Parametric Analog Circuit Modeling + Live SVG Schematics** — 6 textbook topologies (**RC LP/HP**, **Series RLC LP/BP/Notch**, **Unity-Gain Sallen-Key Active LP**) with real physical component units ($\Omega$/k$\Omega$/M$\Omega$, pF/nF/µF, nH/µH/mH), live $f_0$, $Q$, $BW$, damping status, and prewarped bilinear SOS discretization.
- **100 MHz Bench Arbitrary Function Generator (AFG)**:
  - **Front-panel controls**: `OUTPUT ON/OFF` switch, `High-Z / 50 Ω` load impedance, `1 kHz – 100 MHz` sample rates with auto-scaling `ns / µs / ms` & `Hz / kHz / MHz` axes.
  - **Arbitrary Multi-Component Stack**: Add/remove up to 6 simultaneous channels (`Sine`, `Square`, `Triangle`, `Sawtooth`, `Pulse`, `Sinc`) with per-channel frequency, $V_{pp}$, phase, and duty cycle.
  - **RF Modulation & Burst**: **AM**, **FM**, **Linear Chirp**, and **Burst Gate** modes.
  - **Safe Custom Math Formula Mode**: Write any expression $f(t)$ (`exp(-18*t)*sin(2*pi*1200*t)`, `square(...)`, `pulse(...)`, `sinc(...)`) parsed by a zero-`eval` AST compiler.

---

## Core Capabilities

- **High-Performance Scope (`ScopeCanvas`)** — Min-Max pixel-column decimation renders up to 1,000,000 samples at 60 FPS without losing single-sample glitch spikes; mouse-anchored wheel zoom, drag pan, double-click reset, and interactive **Dual Cursors (A/B)** ($\Delta t$, $1/\Delta t$, $\Delta f$).
- **Calibrated Radix-2 FFT** — Coherent-gain normalized magnitude spectrum (Rectangular, Hann, Hamming, Blackman), dB / Linear scale toggle, sub-bin parabolic Top-3 peak detection, and ideal transfer function $|H(f)|$ overlay.
- **Digital & Analog Filter Suite** — **IIR Butterworth SOS** (orders 1–8), **FIR Windowed-Sinc** (LP/HP/BP/BS), **Parametric Analog RC/RLC/Sallen-Key**, and **Custom SPICE Netlists**.
- **One-Click Production Code Export**:
  - **STM32 / ARM CMSIS-DSP** (`arm_biquad_cascade_df2T_f32` with CMSIS negated `a1, a2` & time-reversed `arm_fir_f32`)
  - **Pure C99** (zero external dependencies, drop-in `.h` header)
  - **Python** (`numpy` + `scipy.signal`)
  - **MATLAB** (`sosfilt` / `filter` + `freqz`)
- **Hardware-Ready WebSerial & File Import** — Drag-and-drop `.csv` / PCM `.wav`, or connect directly to STM32 / ESP32 / Arduino in Chrome/Edge via **VOFA+ FireWater (CSV)** and **VOFA+ JustFloat (`float32` LE + `00 00 80 7F`)**.
- **Auto-Detected Bilingual UI** — Seamless `EN / 中文` toggle with `notranslate` protection for engineering terminology.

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

## Example: Custom SPICE Circuit Netlist

Paste or import any `.cir` file into **Filter Designer → SPICE**:

```spice
* 3rd-Order Butterworth RF LC Pi Lowpass (fc = 2 MHz, Z0 = 50 Ohm)
Vin in 0 AC 1
Rs in n1 50
C1 n1 0 1.59n
L1 n1 out 7.96u
C2 out 0 1.59n
Rl out 0 50
.end
```

---

## STM32 / MCU WebSerial Quick Snippet

### FireWater (Text CSV)
```c
printf("%.4f,%.4f\n", adc_raw_voltage, filtered_voltage);
```

### VOFA+ JustFloat (High-Speed Binary)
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
├── dsp/          # Pure TS kernels: FFT, FIR, Butterworth SOS, Analog RC/RLC, SPICE MNA, Codegen
├── workers/      # Off-main-thread Web Worker (latest-frame-wins throttling)
├── sources/      # Bench AFG, safe math formula compiler, CSV/WAV parser, WebSerial, RingBuffer
├── canvas/       # Imperative HiDPI Canvas2D oscilloscope + Min-Max decimation
├── i18n/         # Auto-detected English & Chinese localization
└── components/   # Dark precision-instrument UI, SVG circuit schematics & Code Export Drawer
```

## License

[MIT](./LICENSE) © 2026 Sxy2150
