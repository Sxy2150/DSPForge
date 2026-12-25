# DSPForge `v0.2.1`

**Browser-native 100 MHz Bench Signal Generator, Triggered Digital Phosphor Oscilloscope, Real-time FFT, Analog & SPICE Circuit Simulator, and Production Filter Code Generator.**

[English](./README.md) · [简体中文](./README_ZH.md) · [Live Demo ↗](https://sxy2150.github.io/DSPForge/)

[![Version](https://img.shields.io/badge/Version-v0.2.1-cyan.svg)](https://github.com/Sxy2150/DSPForge/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-22d3ee.svg)](https://sxy2150.github.io/DSPForge/)
[![CI](https://img.shields.io/badge/CI-47%20Tests%20%2B%20Pages-34d399.svg)](./.github/workflows/deploy.yml)

![DSPForge Interactive Demo](./docs/assets/demo.gif)

DSPForge unifies a **100 MHz bench arbitrary function generator**, **hardware-style triggered oscilloscope**, **calibrated FFT spectrum analyzer**, **parametric analog & SPICE circuit simulator**, and **STM32 / C99 / Python / MATLAB filter code generator** inside one zero-install browser workbench — **100% local computation, zero backend cost**.

---

## Gallery

| Standard AM Modulation (`8 kHz / 250 Hz / 75%`) | Wideband FM & Carson's Bandwidth (`β = 100`) |
| :---: | :---: |
| ![AM Modulation](./docs/assets/am-modulation.png) | ![FM Modulation](./docs/assets/fm-modulation.png) |
| **Parametric Analog RLC Circuit + Live SVG Schematic** | **Custom SPICE Netlist MNA Solver (3rd-Order LC Pi)** |
| ![Analog RLC Circuit](./docs/assets/analog-rlc.png) | ![SPICE MNA Solver](./docs/assets/spice-mna.png) |

---

## Scope & Known Limitations

DSPForge is a **lightweight, zero-install browser workbench** for rapid DSP prototyping, education, and quick embedded filter verification. It is **not** a replacement for full desktop engineering suites:

- **When DSPForge is handy**: Trying out a filter or linear RLC circuit in seconds without opening MATLAB/LTspice, inspecting `.csv`/`.wav` recordings on any machine, doing quick UART FireWater/JustFloat checks in Chrome/Edge, or generating clean starter CMSIS-DSP / C99 biquad code.
- **Current limitations** (use dedicated tools when you need these):
  - **SPICE solver is linear-only** (`R`, `C`, `L`, `V`, `E` VCVS) — no nonlinear devices (diodes, BJTs, MOSFETs, saturation); use **LTspice / ngspice** for full analog/power simulation.
  - **Filter family scope**: Windowed-Sinc FIR and Butterworth SOS IIR only (no Chebyshev, Elliptic, or Parks-McClellan optimal equiripple yet).
  - **Serial throughput**: WebSerial works only in Chromium browsers and has lower sustained throughput than native C++ tools like **VOFA+** or SWD memory tools like **STM32CubeMonitor**.

---

## Key Features (`v0.2.1`)

- **Real-Oscilloscope Rendering & Edge Trigger**:
  - **HF-Reject Edge Trigger** (`Rising ↗` / `Falling ↘` / `Free Roll`, `Auto 50%` or manual level) using a zero-phase comparator path + **zero-copy canvas X-axis sub-sample shift** — locks periodic waveforms dead still with **0% high-frequency amplitude attenuation** up to Nyquist.
  - **Smart Anti-Gibbs `Sin(x)/x` & DPO Envelope Rendering**: Lanczos-3 bandlimited reconstruction for smooth analog/RF carriers, automatic vector switching (`Auto` / `Sin(x)/x` / `Linear`) to eliminate Gibbs overshoot on square/sawtooth waves, and Digital Phosphor envelope fill for dense AM/FM traces.
  - **Full 2D Scope Navigation**: Wheel X-zoom, `Shift + Wheel` / Y-axis wheel / `Y+ Y- Auto Y` vertical scaling with 1-2-5 quantized hysteresis, 2D pan, double-click reset, and zoom-aware **Dual Cursors (A/B)** ($\Delta t$, $1/\Delta t$, $\Delta f$).
- **Browser-Native SPICE Netlist Import & MNA Solver** — Paste, edit, or upload `.cir / .sp / .net` linear SPICE circuits (`R`, `C`, `L`, `V`, `E` op-amp with `p/n/u/m/k/meg` suffixes). Runs **pre-factored LU Trapezoidal MNA transient filtering** and **exact Complex MNA AC response** at 60 FPS with live internal node probing (`V(node)`).
- **Parametric Analog Circuits + Live SVG Schematics** — 6 classic topologies (**RC LP/HP**, **Series RLC LP/BP/Notch**, **Unity-Gain Sallen-Key Active LP**) with real physical units ($\Omega$/k$\Omega$/M$\Omega$, pF/nF/µF, nH/µH/mH), live $f_0 / Q / BW$ damping readouts, and prewarped bilinear SOS discretization.
- **100 MHz Bench Arbitrary Function Generator (AFG)** — `OUTPUT ON/OFF`, `High-Z / 50 Ω`, `1 kHz – 100 MHz` sample rates (`ns/µs/ms` & `Hz/kHz/MHz`), up to 6 simultaneous customizable components (`Sine`, `Square`, `Triangle`, `Sawtooth`, `Pulse`, `Sinc`), **AM / FM / Chirp / Burst**, and a zero-`eval` **Custom Math Formula `f(t)`** compiler.
- **One-Click Production Code Export** — **STM32 ARM CMSIS-DSP** (`arm_biquad_cascade_df2T_f32` with CMSIS negated `a1, a2` & time-reversed `arm_fir_f32`), **Pure C99**, **Python (`scipy.signal`)**, **MATLAB**, and **SPICE `.cir`**.
- **Hardware-Ready WebSerial & File Import** — Drag-and-drop `.csv` / PCM `.wav`, or connect directly to STM32 / ESP32 / Arduino in Chrome/Edge via **VOFA+ FireWater (CSV)** and **VOFA+ JustFloat (`float32` LE + `00 00 80 7F`)**.
- **Bilingual UI** — Auto-detected `EN / 中文` interface with `notranslate` protection.

---

## Quick Start

```bash
git clone https://github.com/Sxy2150/DSPForge.git
cd DSPForge
npm install
npm run dev
```

Run tests (47 numerical & parser tests) and production build:

```bash
npm test
npm run build
```

---

## Example: Custom SPICE Netlist & STM32 WebSerial

Paste or upload any `.cir` netlist into **Filter Designer → SPICE**:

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

Stream live ADC samples from STM32 into DSPForge over USB UART (**VOFA+ JustFloat**):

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
├── dsp/          # Pure TS kernels: FFT, FIR, Butterworth SOS, Analog RC/RLC, SPICE MNA, Trigger, Codegen
├── workers/      # Off-main-thread Web Worker (latest-frame-wins throttling)
├── sources/      # Bench AFG, safe math formula compiler, CSV/WAV parser, WebSerial, RingBuffer
├── canvas/       # HiDPI ScopeCanvas (Min-Max, DPO fill, Sin(x)/x, 2D zoom/pan, dual cursors)
├── i18n/         # Auto-detected English & Chinese localization
└── components/   # Dark precision-instrument UI, SVG circuit schematics & Code Export Drawer
```

## License

[MIT](./LICENSE) © 2026 Sxy2150
