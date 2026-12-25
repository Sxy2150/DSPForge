# DSPForge `v0.2.1`

**浏览器端 100 MHz 台式自定义信号源 · 硬件级触发示波器 · 实时 FFT · 模拟/SPICE 电路仿真 & 嵌入式代码生成器**

[English](./README.md) · [简体中文](./README_ZH.md) · [在线体验 Demo ↗](https://sxy2150.github.io/DSPForge/)

![DSPForge 实机演示](./docs/assets/demo.gif)

DSPForge 把 **100 MHz 台式任意波形发生器**、**边沿触发数字荧光示波器**、**校准级 FFT 频谱仪**、**模拟与 SPICE 自定义电路仿真器** 以及 **STM32 / C99 / Python / MATLAB 滤波器代码生成器** 完整融合进单个网页——**零安装、100% 本地计算、零服务器成本**。

---

## 效果画廊

| 标准 AM 调幅波（`8 kHz` 载波 / `250 Hz` 调制 / `75%` 深度） | 宽带 FM 调频与卡森带宽（`8 kHz` 载波 / `Δf = 5 kHz`） |
| :---: | :---: |
| ![AM 调幅波](./docs/assets/am-modulation.png) | ![FM 调频波](./docs/assets/fm-modulation.png) |
| **模拟 RLC 谐振带通电路 + 实时 SVG 原理图** | **自定义 SPICE 网表 MNA 仿真（3 阶射频 LC π 型低通）** |
| ![模拟 RLC 电路](./docs/assets/analog-rlc.png) | ![SPICE 网表仿真](./docs/assets/spice-mna.png) |

---

## 定位与已知局限

DSPForge 是一个面向**快速原型验证、信号处理学习与轻量串口调试**的免安装浏览器工具，它**并非**用来替代专业桌面工程软件：

- **适合的场景**：不想打开几个 GB 的 MATLAB / LTspice 时快速验证频谱、滤波器或线性 RLC 电路；在任意电脑上零安装查看 `.csv` / `.wav` 波形；用 Chrome / Edge 串口快速验证 FireWater / JustFloat 数据流并生成干净的 CMSIS-DSP / C99 起步代码。
- **当前的局限（以下场景请直接使用专业工具）**：
  - **SPICE 求解器仅支持线性元件**（`R`、`C`、`L`、`V`、`E` 理想受控源），不支持二极管、三极管、MOSFET 等非线性器件——完整电路仿真请用 **LTspice / ngspice**。
  - **滤波器种类有限**：目前仅实现窗函数法 FIR 与巴特沃斯 SOS IIR，尚未支持切比雪夫、椭圆或 Parks-McClellan 等纹波最优设计。
  - **串口性能与调试边界**：WebSerial 仅支持 Chromium 内核浏览器，高吞吐多通道传输不如原生 C++ 的 **VOFA+**，也不具备 **STM32CubeMonitor / Keil** 的 SWD 无侵入内存监视能力。

---

## 核心特性（`v0.2.1`）

- **硬件级触发示波器与专业渲染**：
  - **HF-Reject 边沿触发**：支持 `上升沿 ↗` / `下降沿 ↘` / `自由滚动`、`自动 50%` 或手动电平；采用零相位高频抑制比较支路 + **零拷贝 X 轴亚采样平移**，周期波稳稳锁死且逼近奈奎斯特频率时 **0% 幅度衰减**。
  - **智能防吉布斯 `Sin(x)/x` 与 DPO 荧光包络**：正弦/AM/FM 自动带限重建，方波/锯齿波自动切换直线矢量杜绝吉布斯兔耳过冲（也可手动切换 `智能插值 / Sin(x)/x / 直线矢量`），高频密集载波自动渲染平滑 DPO 包络带。
  - **完整二维操控**：滚轮缩放横轴、`Shift + 滚轮` / 左侧 Y 轴区滚轮 / `Y+ Y- 自动Y` 自由调节纵轴（1-2-5 规整量程滞回防抖）、二维拖拽平移、双击复位、以及自适应当前缩放视野的 **双游标 A/B**（$\Delta t$、$1/\Delta t$、$\Delta f$）。
- **自定义电路导入（SPICE 网表 + MNA 求解器）**：支持编辑或上传 `.cir / .sp / .net` 线性 SPICE 网表（`R`、`C`、`L`、`V`、`E` 运放及 `p/n/u/m/k/meg` 单位），用 **预分解 LU 梯形法 MNA** 实时跑瞬态滤波与复数频响，支持自由切换任意节点探测 `V(node)`。
- **模拟电路参数化建模 + 实时 SVG 原理图**：内置 6 种经典拓扑（RC 低通/高通、RLC 串联低通/带通/陷波、Sallen-Key 二阶有源低通），支持真实物理元件单位输入与 $f_0 / Q / BW$ 阻尼诊断。
- **100 MHz 台式完全自定义信号源**：`输出开启/关闭`、`高阻 Hi-Z / 50 Ω`、最多 6 路自由叠加分量（正弦 / 方波 / 三角 / 锯齿 / 脉冲 / Sinc）、**AM / FM / Chirp / Burst**，以及零 `eval` **自定义数学表达式 `f(t)`**。
- **一键导出生产代码**：**STM32 ARM CMSIS-DSP**（自动处理 `arm_biquad_cascade_df2T_f32` 反号与 `arm_fir_f32` 倒序）、**纯 C99**、**Python (`scipy.signal`)**、**MATLAB** 及 **SPICE `.cir`**。
- **文件导入 & 串口直连**：拖拽解析 `.csv` / PCM `.wav`，或通过 WebSerial 直连 STM32 / ESP32 / Arduino（兼容 **VOFA+ FireWater / JustFloat**）。

---

## 快速启动

```bash
git clone https://github.com/Sxy2150/DSPForge.git
cd DSPForge
npm install
npm run dev
```

运行 47 项单元测试与生产构建：

```bash
npm test
npm run build
```

## 开源协议

[MIT](./LICENSE) © 2026 Sxy2150
