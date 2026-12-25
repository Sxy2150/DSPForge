# DSPForge

**浏览器端零安装示波器 · 实时 FFT 频谱分析 · 滤波器设计 & 嵌入式代码生成器**

[English](./README.md) · [简体中文](./README_ZH.md) · [在线体验 Demo](https://sxy2150.github.io/DSPForge/)

![DSPForge 实机演示](./docs/assets/demo.gif)

DSPForge 把 MATLAB Signal Analyzer 与串口绘图工具的核心闭环直接搬进浏览器：**零安装、纯本地计算、零后端成本**。

打开网页即可用内置信号发生器、本地 `.csv` / `.wav` 文件，或通过 **WebSerial 直连 STM32 / ESP32 / Arduino 串口** 实时观察时域波形与 FFT 频谱，滑动参数实时设计 FIR / Butterworth IIR 滤波器，并一键导出可直接编译运行的 **STM32 ARM CMSIS-DSP**、**纯 C99**、**Python** 和 **MATLAB** 代码。

---

## 核心特性

- **零硬件 3 秒上手**：开机自带含噪双音、50 Hz 工频干扰、线性扫频 Chirp 预设，打开就能体验实时滤噪效果。
- **工程级示波器渲染**：内置 Min-Max 像素列降采样，最高支持 100 万采样点 60FPS 缩放平移且不丢失单点毛刺；支持滚轮定点缩放、双击复位与 **双游标（A/B）测量**（$\Delta t$、$1/\Delta t$、$\Delta f$）。
- **校准级 Radix-2 FFT**：支持矩形窗 / Hann / Hamming / Blackman 窗与相干增益幅度补偿、dB / 线性刻度切换、抛物线插值 Top-3 峰值自动标注，以及理论滤波器 $|H(f)|$ 曲线叠加。
- **数值稳定的滤波器设计器**：
  - **IIR Butterworth SOS**：模拟原型极点 + 预畸变双线性变换 + 级联二阶节（DF2T），1~8 阶极低截止频率下依然稳定不发散。
  - **FIR 窗函数法**：支持低通 / 高通 / 带通 / 带阻，高通与带阻自动强制 I 型奇数抽头线性相位并做通带归一化。
- **一键导出生产代码**：
  - **STM32 / ARM CMSIS-DSP**（自动处理 `arm_biquad_cascade_df2T_f32` 的 `-a1, -a2` 反号规范与 `arm_fir_f32` 倒序系数）
  - **纯 C99 单头文件**（零外部依赖，开箱即用）
  - **Python**（`numpy` + `scipy.signal`）
  - **MATLAB**（`sosfilt` / `filter` + `freqz`）
- **嵌入式串口直连**：Chrome / Edge 浏览器通过 WebSerial 直连硬件，原生兼容 **VOFA+ FireWater（CSV 文本）** 与 **JustFloat（小端 `float32` + `00 00 80 7F` 帧尾）**。

---

## 快速启动

```bash
git clone https://github.com/Sxy2150/DSPForge.git
cd DSPForge
npm install
npm run dev
```

运行单元测试与生产构建：

```bash
npm test
npm run build
```

## 开源协议

[MIT](./LICENSE) © 2026 Sxy2150
