# DSPForge `v0.2.0`

**浏览器端台式自定义信号源 · 示波器 · 实时 FFT · 模拟/SPICE 电路仿真 & 嵌入式滤波器代码生成器**

[English](./README.md) · [简体中文](./README_ZH.md) · [在线体验 Demo ↗](https://sxy2150.github.io/DSPForge/)

![DSPForge 实机演示](./docs/assets/demo.gif)

DSPForge 把 **100 MHz 台式任意波形发生器**、**60FPS 高刷示波器**、**校准级 FFT 频谱仪**、**模拟与 SPICE 自定义电路仿真器** 以及 **STM32/C/Python/MATLAB 滤波器代码生成器** 完整融合进浏览器——**零安装、100% 本地计算、零服务器成本**。

---

## 效果画廊

| 标准 AM 调幅波（`8 kHz` 载波 / `250 Hz` 调制 / `75%` 深度） | 宽带 FM 调频与卡森带宽（`8 kHz` 载波 / `Δf = 5 kHz`） |
| :---: | :---: |
| ![AM 调幅波](./docs/assets/am-modulation.png) | ![FM 调频波](./docs/assets/fm-modulation.png) |
| **模拟 RLC 谐振带通电路 + 实时 SVG 原理图** | **自定义 SPICE 网表 MNA 仿真（3 阶射频 LC π 型低通）** |
| ![模拟 RLC 电路](./docs/assets/analog-rlc.png) | ![SPICE 网表仿真](./docs/assets/spice-mna.png) |

---

## `v0.2.0` 重磅更新

- **自定义电路导入（浏览器原生 SPICE 网表 + MNA 求解器）**：
  - 支持直接编辑或拖拽上传 `.cir / .sp / .net` 线性 SPICE 网表（兼容 LTspice / Multisim / KiCad，支持 `R`、`C`、`L`、`V`、`E` 运放与 `p/n/u/m/k/meg` 单位）。
  - 浏览器本地运行 **预分解 LU 梯形法 MNA 瞬态滤波** 与 **复数 MNA 精确频响**，支持自由切换任意内部节点探测 `V(node)`，内置 3 阶射频 LC π 型低通、双 T 50 Hz 陷波、运放 Sallen-Key 模板。
- **模拟无源/有源电路参数化建模 + 实时 SVG 原理图**：
  - 内置 6 种经典拓扑（**RC 低通/高通**、**RLC 串联低通/带通/陷波**、**Sallen-Key 二阶有源低通**），支持真实工程元件单位输入、实时计算 $f_0 / Q / BW$ 与阻尼状态，并支持按采样率一键配参。
- **100 MHz 台式级完全自定义信号发生器**：
  - **真实仪器面板**：总输出开关（`输出开启/关闭`）、`高阻 Hi-Z / 50 Ω 匹配` 负载阻抗切换、`1 kHz ~ 100 MHz` 采样率与全站 `ns/µs/ms`、`Hz/kHz/MHz` 自适应刻度。
  - **任意多分量叠加栈**：自由增删多路独立波形（正弦 / 方波 / 三角 / 锯齿 / 脉冲 / Sinc），每路独立频率、峰峰值、相位与占空比。
  - **射频调制与突发模式**：支持 **AM 调幅**、**FM 调频**、**高频线性扫频 Chirp** 及 **脉冲串门控（Burst）**。
  - **安全自定义数学公式**：零 `eval` 解析器，直接输入 `exp(-18*t)*sin(2*pi*1200*t)` 等任意数学表达式生成波形。

---

## 核心特性

- **工程级示波器渲染**：Min-Max 像素列降采样，最高支持 100 万采样点 60FPS 缩放平移不丢单点毛刺；滚轮定点缩放、双击复位、**双游标 A/B** 实时测 $\Delta t$、$1/\Delta t$、$\Delta f$。
- **校准级 Radix-2 FFT**：4 种窗函数相干增益归一化、dB / 线性刻度切换、抛物线插值 Top-3 峰值自动标注、理想 $|H(f)|$ 曲线叠加。
- **一键导出生产代码**：支持 **STM32 ARM CMSIS-DSP**（自动处理 `arm_biquad_cascade_df2T_f32` 的 `-a1, -a2` 反号与 `arm_fir_f32` 倒序抽头）、**纯 C99 零依赖头文件**、**Python (`scipy.signal`)** 和 **MATLAB**。
- **硬件串口直连 & 本地文件**：拖拽解析 `.csv` / PCM `.wav`，或通过 Chrome / Edge WebSerial 直连 STM32 / ESP32 / Arduino（原生兼容 **VOFA+ FireWater / JustFloat** 协议）。

---

## 快速启动

```bash
git clone https://github.com/Sxy2150/DSPForge.git
cd DSPForge
npm install
npm run dev
```

运行测试与构建：

```bash
npm test
npm run build
```

## 开源协议

[MIT](./LICENSE) © 2026 Sxy2150
