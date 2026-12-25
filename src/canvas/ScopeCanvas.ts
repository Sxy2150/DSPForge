import type { SpectrumPeak, TriggerStatus } from '../types/signal';
import { decimateMinMax } from './decimate';

export type ScopeDomain = 'time' | 'frequency';
export type InterpMode = 'auto' | 'sinx' | 'linear';

export interface CursorReadout {
  domain: ScopeDomain;
  enabled: boolean;
  xUnit: string;
  aX: number;
  bX: number;
  deltaX: number;
  aY: number | null;
  bY: number | null;
  deltaY: number | null;
}

export interface ScopeDataPayload {
  domain: ScopeDomain;
  xMin: number;
  xMax: number;
  yUnit: string;
  xUnit: string;
  emptyText?: string;
  fixedYRange?: [number, number];
  primary: Float64Array;
  secondary?: Float64Array | null;
  overlay?: Float64Array | null;
  peaks?: SpectrumPeak[] | null;
  triggerStatus?: TriggerStatus | null;
  primaryLabel?: string;
  secondaryLabel?: string;
  overlayLabel?: string;
}

const PAD = { top: 26, right: 18, bottom: 28, left: 58 };

function formatAxisNum(val: number, unit: string): string {
  const abs = Math.abs(val);
  if (unit === 'Hz') {
    if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
    if (abs >= 1_000) return `${(val / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
    return `${val.toFixed(abs >= 100 ? 0 : 1)}`;
  }
  if (unit === 'ms' || unit === 'µs' || unit === 'ns' || unit === 's') {
    if (abs >= 100) return val.toFixed(0);
    if (abs >= 10) return val.toFixed(1);
    return val.toFixed(2);
  }
  if (unit === 'dB') {
    return `${val.toFixed(0)}`;
  }
  if (abs >= 100) return val.toFixed(0);
  if (abs >= 1) return val.toFixed(2);
  return val.toFixed(3);
}

function sincNorm(x: number): number {
  const ax = Math.abs(x);
  if (ax < 1e-12) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

/**
 * Lanczos-3 (bandlimited Sin(x)/x) interpolation used by real digital oscilloscopes
 * to accurately reconstruct continuous-time peaks of high-frequency carriers near Nyquist.
 */
function evalSinXOverX(series: Float64Array, tIdx: number): number {
  const i0 = Math.floor(tIdx);
  const frac = tIdx - i0;
  if (Math.abs(frac) < 1e-6) {
    return series[Math.max(0, Math.min(series.length - 1, i0))];
  }
  let acc = 0;
  let wSum = 0;
  const a = 3;
  const last = series.length - 1;
  for (let k = -a + 1; k <= a; k++) {
    const idx = i0 + k;
    const clamped = idx < 0 ? 0 : idx > last ? last : idx;
    const dx = tIdx - idx;
    if (Math.abs(dx) < a) {
      const w = sincNorm(dx) * sincNorm(dx / a);
      acc += series[clamped] * w;
      wSum += w;
    }
  }
  return wSum > 1e-9 ? acc / wSum : series[Math.max(0, Math.min(last, i0))];
}

export class ScopeCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;

  private width = 0;
  private height = 0;
  private dpr = 1;

  private data: ScopeDataPayload | null = null;
  private viewStartFrac = 0;
  private viewEndFrac = 1;
  private manualYRange: [number, number] | null = null;
  private interpMode: InterpMode = 'auto';

  private cursorsEnabled = false;
  private cursorAFrac = 0.28;
  private cursorBFrac = 0.68;
  private dragTarget: 'none' | 'pan' | 'cursorA' | 'cursorB' = 'none';
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartViewStart = 0;
  private dragStartViewEnd = 1;
  private dragStartYRange: [number, number] | null = null;
  private lastComputedYRange: [number, number] = [-1, 1];
  private hoverX: number | null = null;
  private hoverY: number | null = null;
  private heldTimeRange: [number, number] | null = null;

  private onCursorChange?: (readout: CursorReadout) => void;

  constructor(canvas: HTMLCanvasElement, onCursorChange?: (readout: CursorReadout) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onCursorChange = onCursorChange;

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(canvas);
    this.handleResize();

    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('dblclick', this.onDoubleClick);
  }

  setCursorsEnabled(enabled: boolean): void {
    this.cursorsEnabled = enabled;
    if (enabled) {
      // Ensure cursors land inside the currently visible zoomed viewport
      const visSpan = this.viewEndFrac - this.viewStartFrac;
      if (
        this.cursorAFrac < this.viewStartFrac ||
        this.cursorAFrac > this.viewEndFrac ||
        this.cursorBFrac < this.viewStartFrac ||
        this.cursorBFrac > this.viewEndFrac
      ) {
        this.cursorAFrac = this.viewStartFrac + visSpan * 0.25;
        this.cursorBFrac = this.viewStartFrac + visSpan * 0.75;
      }
    }
    this.render();
    this.emitCursorReadout();
  }

  clear(emptyText?: string): void {
    this.data = emptyText
      ? {
          domain: this.data?.domain ?? 'time',
          xMin: 0,
          xMax: 1,
          xUnit: this.data?.xUnit ?? 'ms',
          yUnit: this.data?.yUnit ?? 'V',
          emptyText,
          primary: new Float64Array(0),
        }
      : null;
    this.heldTimeRange = null;
    this.render();
  }

  setInterpMode(mode: InterpMode): void {
    this.interpMode = mode;
    this.render();
  }

  zoomY(factor: number): void {
    const [yMin, yMax] = this.manualYRange ?? this.lastComputedYRange;
    const center = 0.5 * (yMin + yMax);
    const half = Math.max(1e-5, 0.5 * (yMax - yMin) * factor);
    this.manualYRange = [center - half, center + half];
    this.render();
  }

  resetYZoom(): void {
    this.manualYRange = null;
    this.heldTimeRange = null;
    this.render();
  }

  resetZoom(): void {
    this.viewStartFrac = 0;
    this.viewEndFrac = 1;
    this.manualYRange = null;
    this.heldTimeRange = null;
    this.render();
    this.emitCursorReadout();
  }

  updateData(payload: ScopeDataPayload): void {
    this.data = payload;
    this.render();
    if (this.cursorsEnabled) {
      this.emitCursorReadout();
    }
  }

  private handleResize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(100, Math.floor(rect.width));
    this.height = Math.max(80, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.render();
  }

  private plotRect() {
    return {
      left: PAD.left,
      top: PAD.top,
      width: Math.max(10, this.width - PAD.left - PAD.right),
      height: Math.max(10, this.height - PAD.top - PAD.bottom),
    };
  }

  private fracToPlotX(frac: number, plotLeft: number, plotW: number): number {
    const span = Math.max(1e-6, this.viewEndFrac - this.viewStartFrac);
    return plotLeft + ((frac - this.viewStartFrac) / span) * plotW;
  }

  private plotXToFrac(px: number, plotLeft: number, plotW: number): number {
    const t = (px - plotLeft) / Math.max(1, plotW);
    return this.viewStartFrac + t * (this.viewEndFrac - this.viewStartFrac);
  }

  private sampleAtFrac(arr: Float64Array | null | undefined, frac: number): number | null {
    if (!arr || arr.length === 0) return null;
    const idx = Math.max(0, Math.min(arr.length - 1, Math.round(frac * (arr.length - 1))));
    return arr[idx];
  }

  private emitCursorReadout(): void {
    if (!this.onCursorChange || !this.data) return;
    const { domain, xMin, xMax, primary, secondary } = this.data;
    const activeSeries = secondary ?? primary;
    const span = xMax - xMin;
    const aX = xMin + this.cursorAFrac * span;
    const bX = xMin + this.cursorBFrac * span;
    const aY = this.sampleAtFrac(activeSeries, this.cursorAFrac);
    const bY = this.sampleAtFrac(activeSeries, this.cursorBFrac);
    this.onCursorChange({
      domain,
      enabled: this.cursorsEnabled,
      xUnit: this.data.xUnit,
      aX,
      bX,
      deltaX: Math.abs(bX - aX),
      aY,
      bY,
      deltaY: aY !== null && bY !== null ? bY - aY : null,
    });
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const plot = this.plotRect();
    const zoomFactor = e.deltaY < 0 ? 0.8 : 1.25;

    // Shift + Wheel OR scrolling over the left Y-axis tick strip zooms Y axis
    if (e.shiftKey || px < plot.left) {
      const [yMin, yMax] = this.manualYRange ?? this.lastComputedYRange;
      const relY = Math.max(0, Math.min(1, (py - plot.top) / plot.height));
      const anchorVal = yMax - relY * (yMax - yMin);
      const newSpan = Math.max(1e-4, (yMax - yMin) * zoomFactor);
      const nextMax = anchorVal + relY * newSpan;
      const nextMin = nextMax - newSpan;
      this.manualYRange = [nextMin, nextMax];
      this.render();
      return;
    }

    const rel = Math.max(0, Math.min(1, (px - plot.left) / plot.width));
    const anchor = this.viewStartFrac + rel * (this.viewEndFrac - this.viewStartFrac);

    const oldSpan = this.viewEndFrac - this.viewStartFrac;
    const newSpan = Math.max(0.002, Math.min(1, oldSpan * zoomFactor));

    let nextStart = anchor - rel * newSpan;
    let nextEnd = nextStart + newSpan;
    if (nextStart < 0) {
      nextStart = 0;
      nextEnd = newSpan;
    }
    if (nextEnd > 1) {
      nextEnd = 1;
      nextStart = Math.max(0, 1 - newSpan);
    }

    this.viewStartFrac = nextStart;
    this.viewEndFrac = nextEnd;
    this.render();
  };

  private onPointerDown = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const plot = this.plotRect();

    if (this.cursorsEnabled) {
      const ax = this.fracToPlotX(this.cursorAFrac, plot.left, plot.width);
      const bx = this.fracToPlotX(this.cursorBFrac, plot.left, plot.width);
      if (Math.abs(px - ax) <= 10) {
        this.dragTarget = 'cursorA';
        this.canvas.style.cursor = 'ew-resize';
        return;
      }
      if (Math.abs(px - bx) <= 10) {
        this.dragTarget = 'cursorB';
        this.canvas.style.cursor = 'ew-resize';
        return;
      }
    }

    this.dragTarget = 'pan';
    this.dragStartX = px;
    this.dragStartY = py;
    this.dragStartViewStart = this.viewStartFrac;
    this.dragStartViewEnd = this.viewEndFrac;
    this.dragStartYRange = this.manualYRange ? [...this.manualYRange] : [...this.lastComputedYRange];
    this.canvas.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const plot = this.plotRect();

    if (this.dragTarget === 'none') {
      const inside =
        px >= plot.left &&
        px <= plot.left + plot.width &&
        py >= plot.top &&
        py <= plot.top + plot.height;

      if (inside) {
        this.hoverX = px;
        this.hoverY = py;
        if (this.cursorsEnabled) {
          const ax = this.fracToPlotX(this.cursorAFrac, plot.left, plot.width);
          const bx = this.fracToPlotX(this.cursorBFrac, plot.left, plot.width);
          this.canvas.style.cursor =
            Math.abs(px - ax) <= 10 || Math.abs(px - bx) <= 10 ? 'ew-resize' : 'crosshair';
        } else {
          this.canvas.style.cursor = 'crosshair';
        }
        this.render();
      } else if (this.hoverX !== null) {
        this.hoverX = null;
        this.hoverY = null;
        this.render();
      }
      return;
    }

    if (this.dragTarget === 'cursorA') {
      this.cursorAFrac = Math.max(0, Math.min(1, this.plotXToFrac(px, plot.left, plot.width)));
      this.render();
      this.emitCursorReadout();
    } else if (this.dragTarget === 'cursorB') {
      this.cursorBFrac = Math.max(0, Math.min(1, this.plotXToFrac(px, plot.left, plot.width)));
      this.render();
      this.emitCursorReadout();
    } else if (this.dragTarget === 'pan') {
      const span = this.dragStartViewEnd - this.dragStartViewStart;
      const dxFrac = -((px - this.dragStartX) / plot.width) * span;
      let s = this.dragStartViewStart + dxFrac;
      let end = s + span;
      if (s < 0) {
        s = 0;
        end = span;
      }
      if (end > 1) {
        end = 1;
        s = Math.max(0, 1 - span);
      }
      this.viewStartFrac = s;
      this.viewEndFrac = end;

      // Vertical pan only when dragging clearly vertically or already in manual Y mode
      const dxPx = px - this.dragStartX;
      const dyPx = py - this.dragStartY;
      const intentionalVertical =
        this.manualYRange !== null || (Math.abs(dyPx) > 14 && Math.abs(dyPx) > Math.abs(dxPx) * 0.9);
      if (this.dragStartYRange && intentionalVertical) {
        const [y0, y1] = this.dragStartYRange;
        const yShift = (dyPx / plot.height) * (y1 - y0);
        this.manualYRange = [y0 + yShift, y1 + yShift];
      }
      this.render();
    }
  };

  private onPointerUp = (): void => {
    if (this.dragTarget !== 'none') {
      this.dragTarget = 'none';
      this.canvas.style.cursor = 'crosshair';
    }
  };

  private onPointerLeave = (): void => {
    if (this.dragTarget === 'none') {
      this.hoverX = null;
      this.hoverY = null;
      this.render();
    }
  };

  private onDoubleClick = (): void => {
    this.resetZoom();
  };

  private computeYBounds(data: ScopeDataPayload, startIdx: number, endIdx: number): [number, number] {
    if (this.manualYRange) {
      return this.manualYRange;
    }
    if (data.fixedYRange) {
      return data.fixedYRange;
    }

    let min = Infinity;
    let max = -Infinity;
    const scan = (arr: Float64Array | null | undefined) => {
      if (!arr || arr.length === 0) return;
      const s = Math.max(0, Math.min(arr.length - 1, startIdx));
      const e = Math.max(s, Math.min(arr.length - 1, endIdx));
      const step = Math.max(1, Math.floor((e - s) / 4000));
      for (let i = s; i <= e; i += step) {
        const v = arr[i];
        if (v < min) min = v;
        if (v > max) max = v;
      }
    };

    scan(data.primary);
    scan(data.secondary);

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return [-1, 1];
    }

    if (data.domain === 'frequency') {
      const top = Math.max(0.05, max * 1.15);
      return [0, top];
    }

    // Quantize time-domain Y bounds to clean 1-2-2.5-5 oscilloscope steps with hysteresis
    // so white noise does not make the vertical grid bounce frame-to-frame.
    const center = 0.5 * (min + max);
    const halfSpan = Math.max(1e-4, 0.5 * (max - min));
    const desiredHalf = halfSpan * 1.18;

    const quantizeNice = (val: number): number => {
      const exp = Math.floor(Math.log10(val));
      const base = Math.pow(10, exp);
      const norm = val / base;
      const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
      const nice = steps.find((s) => s >= norm) ?? 10;
      return nice * base;
    };

    const niceHalf = quantizeNice(desiredHalf);
    // Snap center to 0 when DC offset is small relative to amplitude
    const niceCenter = Math.abs(center) < niceHalf * 0.15 ? 0 : Math.round((center / niceHalf) * 4) * (niceHalf / 4);
    const candidate: [number, number] = [niceCenter - niceHalf, niceCenter + niceHalf];

    if (this.heldTimeRange) {
      const [hMin, hMax] = this.heldTimeRange;
      const hSpan = hMax - hMin;
      const fitsInside = min >= hMin + hSpan * 0.03 && max <= hMax - hSpan * 0.03;
      const notTooTiny = max - min >= hSpan * 0.32;
      if (fitsInside && notTooTiny) {
        return this.heldTimeRange;
      }
    }

    this.heldTimeRange = candidate;
    return candidate;
  }

  private hasSharpJump(series: Float64Array, startIdx: number, endIdx: number): boolean {
    let min = Infinity;
    let max = -Infinity;
    let maxStep = 0;
    const s = Math.max(0, startIdx);
    const e = Math.min(series.length - 1, endIdx);
    for (let i = s; i <= e; i++) {
      const v = series[i];
      if (v < min) min = v;
      if (v > max) max = v;
      if (i > s) {
        const d = Math.abs(v - series[i - 1]);
        if (d > maxStep) maxStep = d;
      }
    }
    const span = max - min;
    return span > 1e-6 && maxStep > span * 0.62;
  }

  private drawTrace(
    series: Float64Array,
    startIdx: number,
    endIdx: number,
    plot: { left: number; top: number; width: number; height: number },
    yMin: number,
    yMax: number,
    color: string,
    lineWidth: number,
    dashed = false,
    useSinXInterp = false,
    subSampleShift = 0,
  ): void {
    const ctx = this.ctx;
    const len = series.length;
    if (len < 2) return;

    const ySpan = Math.max(1e-9, yMax - yMin);
    const mapY = (val: number) =>
      plot.top + plot.height - ((val - yMin) / ySpan) * plot.height;
    const mapX = (idx: number) => {
      const frac = (idx - subSampleShift) / (len - 1);
      return this.fracToPlotX(frac, plot.left, plot.width);
    };

    const dec = decimateMinMax(series, startIdx, endIdx, Math.floor(plot.width));

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.setLineDash(dashed ? [5, 4] : []);

    if (dec.mode === 'direct') {
      const visCount = dec.endIndex - dec.startIndex + 1;
      const allowSinX =
        useSinXInterp &&
        !dashed &&
        visCount >= 6 &&
        visCount <= 1400 &&
        (this.interpMode === 'sinx' ||
          (this.interpMode === 'auto' && !this.hasSharpJump(series, dec.startIndex, dec.endIndex)));
      const subSteps = visCount <= 180 ? 8 : visCount <= 600 ? 4 : 3;

      ctx.beginPath();
      if (allowSinX) {
        let first = true;
        for (let i = dec.startIndex; i < dec.endIndex; i++) {
          for (let s = 0; s < subSteps; s++) {
            const tIdx = i + s / subSteps;
            const x = mapX(tIdx);
            const y = mapY(evalSinXOverX(series, tIdx));
            if (first) {
              ctx.moveTo(x, y);
              first = false;
            } else {
              ctx.lineTo(x, y);
            }
          }
        }
        ctx.lineTo(mapX(dec.endIndex), mapY(series[dec.endIndex]));
      } else {
        for (let i = dec.startIndex; i <= dec.endIndex; i++) {
          const x = mapX(i);
          const y = mapY(series[i]);
          if (i === dec.startIndex) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    } else {
      // Digital Phosphor (DPO) smooth envelope fill + crisp outer contour for dense HF/AM signals
      if (!dashed) {
        ctx.save();
        ctx.fillStyle = color;
        ctx.globalAlpha = color.startsWith('rgba') ? 0.22 : 0.34;
        ctx.beginPath();
        for (let b = 0; b < dec.buckets; b++) {
          const x = plot.left + (b / Math.max(1, dec.buckets - 1)) * plot.width;
          const yTop = mapY(dec.maxs[b]);
          if (b === 0) ctx.moveTo(x, yTop);
          else ctx.lineTo(x, yTop);
        }
        for (let b = dec.buckets - 1; b >= 0; b--) {
          const x = plot.left + (b / Math.max(1, dec.buckets - 1)) * plot.width;
          const yBot = mapY(dec.mins[b]);
          ctx.lineTo(x, yBot);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Draw crisp upper & lower envelope curves (eliminates moire sawtooth striping)
      ctx.beginPath();
      for (let b = 0; b < dec.buckets; b++) {
        const x = plot.left + (b / Math.max(1, dec.buckets - 1)) * plot.width;
        const yTop = mapY(dec.maxs[b]);
        if (b === 0) ctx.moveTo(x, yTop);
        else ctx.lineTo(x, yTop);
      }
      ctx.stroke();

      ctx.beginPath();
      for (let b = 0; b < dec.buckets; b++) {
        const x = plot.left + (b / Math.max(1, dec.buckets - 1)) * plot.width;
        const yBot = mapY(dec.mins[b]);
        if (b === 0) ctx.moveTo(x, yBot);
        else ctx.lineTo(x, yBot);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Background
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, this.width, this.height);

    const plot = this.plotRect();

    // Plot interior background
    ctx.fillStyle = '#0E131D';
    ctx.fillRect(plot.left, plot.top, plot.width, plot.height);

    const data = this.data;
    if (!data || data.primary.length < 2) {
      ctx.fillStyle = '#64748B';
      ctx.font = '12px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        data?.emptyText ?? 'Waiting for signal...',
        plot.left + plot.width / 2,
        plot.top + plot.height / 2,
      );
      ctx.restore();
      return;
    }

    const totalPts = data.primary.length;
    const startIdx = Math.floor(this.viewStartFrac * (totalPts - 1));
    const endIdx = Math.ceil(this.viewEndFrac * (totalPts - 1));
    const [yMin, yMax] = this.computeYBounds(data, startIdx, endIdx);
    this.lastComputedYRange = [yMin, yMax];
    const ySpan = Math.max(1e-9, yMax - yMin);

    const visXMin = data.xMin + this.viewStartFrac * (data.xMax - data.xMin);
    const visXMax = data.xMin + this.viewEndFrac * (data.xMax - data.xMin);

    // Grid lines
    const xTicks = 8;
    const yTicks = 6;
    ctx.strokeStyle = '#1A2232';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= xTicks; i++) {
      const x = Math.round(plot.left + (i / xTicks) * plot.width) + 0.5;
      ctx.moveTo(x, plot.top);
      ctx.lineTo(x, plot.top + plot.height);
    }
    for (let j = 0; j <= yTicks; j++) {
      const y = Math.round(plot.top + (j / yTicks) * plot.height) + 0.5;
      ctx.moveTo(plot.left, y);
      ctx.lineTo(plot.left + plot.width, y);
    }
    ctx.stroke();

    // Zero reference line in time domain
    if (data.domain === 'time' && yMin < 0 && yMax > 0) {
      const zeroY = Math.round(plot.top + plot.height - ((0 - yMin) / ySpan) * plot.height) + 0.5;
      ctx.strokeStyle = '#2B374D';
      ctx.beginPath();
      ctx.moveTo(plot.left, zeroY);
      ctx.lineTo(plot.left + plot.width, zeroY);
      ctx.stroke();
    }

    // Oscilloscope trigger level & pre-trigger position markers
    if (data.domain === 'time' && data.triggerStatus && data.triggerStatus.mode !== 'off') {
      const trig = data.triggerStatus;
      if (trig.level >= yMin && trig.level <= yMax) {
        const ty =
          Math.round(plot.top + plot.height - ((trig.level - yMin) / ySpan) * plot.height) + 0.5;
        ctx.save();
        ctx.strokeStyle = trig.triggered
          ? 'rgba(245, 158, 11, 0.35)'
          : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(plot.left, ty);
        ctx.lineTo(plot.left + plot.width, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = trig.triggered ? '#F59E0B' : '#64748B';
        ctx.beginPath();
        ctx.moveTo(plot.left + plot.width, ty);
        ctx.lineTo(plot.left + plot.width + 6, ty - 4);
        ctx.lineTo(plot.left + plot.width + 6, ty + 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (
        trig.triggered &&
        trig.preTriggerFrac >= this.viewStartFrac &&
        trig.preTriggerFrac <= this.viewEndFrac
      ) {
        const tx = this.fracToPlotX(trig.preTriggerFrac, plot.left, plot.width);
        ctx.save();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.moveTo(tx, plot.top + 6);
        ctx.lineTo(tx - 4, plot.top);
        ctx.lineTo(tx + 4, plot.top);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Clip to plot area for traces
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.left, plot.top, plot.width, plot.height);
    ctx.clip();

    // Primary trace (Raw)
    const hasSecondary = Boolean(data.secondary && data.secondary.length > 1);
    const isTime = data.domain === 'time';
    const subShift = isTime && data.triggerStatus?.triggered ? data.triggerStatus.subSampleOffset : 0;
    this.drawTrace(
      data.primary,
      startIdx,
      endIdx,
      plot,
      yMin,
      yMax,
      hasSecondary ? 'rgba(34, 211, 238, 0.42)' : '#22D3EE',
      hasSecondary ? 1.25 : 1.75,
      false,
      isTime,
      subShift,
    );

    // Secondary trace (Filtered)
    if (data.secondary && data.secondary.length > 1) {
      this.drawTrace(
        data.secondary,
        startIdx,
        endIdx,
        plot,
        yMin,
        yMax,
        '#F59E0B',
        1.85,
        false,
        isTime,
        subShift,
      );
    }

    // Ideal filter magnitude response overlay (dashed emerald)
    if (data.overlay && data.overlay.length > 1) {
      this.drawTrace(data.overlay, startIdx, endIdx, plot, yMin, yMax, '#34D399', 1.5, true);
    }

    // Spectrum peak badges
    if (data.domain === 'frequency' && data.peaks && data.peaks.length > 0) {
      const xRange = Math.max(1e-9, data.xMax - data.xMin);
      const placedLabels: Array<{ x: number; y: number }> = [];

      for (const peak of data.peaks) {
        const frac = (peak.freqHz - data.xMin) / xRange;
        if (frac < this.viewStartFrac || frac > this.viewEndFrac) continue;
        const px = this.fracToPlotX(frac, plot.left, plot.width);
        const yVal = data.yUnit === 'dB' ? peak.magDb : peak.magLinear;
        const py = plot.top + plot.height - ((yVal - yMin) / ySpan) * plot.height;
        if (py < plot.top - 4 || py > plot.top + plot.height + 4) continue;

        // Marker dot
        ctx.fillStyle = hasSecondary ? '#F59E0B' : '#22D3EE';
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();

        const label =
          peak.freqHz >= 1_000_000
            ? `${(peak.freqHz / 1_000_000).toFixed(2)} MHz`
            : peak.freqHz >= 1_000
              ? `${(peak.freqHz / 1_000).toFixed(2)} kHz`
              : `${peak.freqHz.toFixed(1)} Hz`;

        ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
        const tw = ctx.measureText(label).width + 10;
        let lx = Math.max(plot.left + 4, Math.min(plot.left + plot.width - tw - 4, px - tw / 2));
        let ly = Math.max(plot.top + 16, py - 10);

        for (const prev of placedLabels) {
          if (Math.abs(prev.x - lx) < tw && Math.abs(prev.y - ly) < 16) {
            ly += 18;
          }
        }
        placedLabels.push({ x: lx, y: ly });

        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1;
        ctx.fillRect(lx, ly - 11, tw, 15);
        ctx.strokeRect(lx, ly - 11, tw, 15);

        ctx.fillStyle = '#E2E8F0';
        ctx.textAlign = 'left';
        ctx.fillText(label, lx + 5, ly);
      }
    }

    // Interactive Cursors A & B
    if (this.cursorsEnabled) {
      const drawCursor = (frac: number, color: string, tag: string) => {
        if (frac < this.viewStartFrac || frac > this.viewEndFrac) return;
        const cx = Math.round(this.fracToPlotX(frac, plot.left, plot.width)) + 0.5;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, plot.top);
        ctx.lineTo(cx, plot.top + plot.height);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.fillRect(cx - 8, plot.top, 16, 14);
        ctx.fillStyle = '#0B0E14';
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(tag, cx, plot.top + 11);
        ctx.restore();
      };

      drawCursor(this.cursorAFrac, '#A78BFA', 'A');
      drawCursor(this.cursorBFrac, '#FB7185', 'B');
    }

    // Subtle hover crosshair
    if (this.hoverX !== null && this.hoverY !== null) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(this.hoverX, plot.top);
      ctx.lineTo(this.hoverX, plot.top + plot.height);
      ctx.moveTo(plot.left, this.hoverY);
      ctx.lineTo(plot.left + plot.width, this.hoverY);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // end clip

    // Plot border
    ctx.strokeStyle = '#253147';
    ctx.lineWidth = 1;
    ctx.strokeRect(plot.left + 0.5, plot.top + 0.5, plot.width - 1, plot.height - 1);

    // Axis labels
    ctx.fillStyle = '#7C8BA1';
    ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';

    // X ticks
    ctx.textAlign = 'center';
    for (let i = 0; i <= xTicks; i++) {
      const val = visXMin + (i / xTicks) * (visXMax - visXMin);
      const x = plot.left + (i / xTicks) * plot.width;
      ctx.fillText(formatAxisNum(val, data.xUnit), x, plot.top + plot.height + 16);
    }

    // Y ticks
    ctx.textAlign = 'right';
    for (let j = 0; j <= yTicks; j++) {
      const val = yMax - (j / yTicks) * (yMax - yMin);
      const y = plot.top + (j / yTicks) * plot.height;
      ctx.fillText(formatAxisNum(val, data.yUnit), plot.left - 8, y + 3.5);
    }

    // Top-left legend strip
    let legendX = plot.left;
    const legendY = 16;
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'left';

    const drawLegendItem = (label: string | undefined, color: string, dashed = false) => {
      if (!label) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash(dashed ? [4, 2] : []);
      ctx.beginPath();
      ctx.moveTo(legendX, legendY - 3.5);
      ctx.lineTo(legendX + 14, legendY - 3.5);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(label, legendX + 19, legendY);
      legendX += ctx.measureText(label).width + 34;
    };

    drawLegendItem(data.primaryLabel, hasSecondary ? 'rgba(34, 211, 238, 0.7)' : '#22D3EE');
    if (hasSecondary) drawLegendItem(data.secondaryLabel, '#F59E0B');
    if (data.overlay && data.overlay.length > 1) {
      drawLegendItem(data.overlayLabel, '#34D399', true);
    }

    // Top-right axis units & zoom hint
    const zoomRatio = 1 / Math.max(1e-6, this.viewEndFrac - this.viewStartFrac);
    const rightInfo =
      zoomRatio > 1.05
        ? `${data.xUnit} / ${data.yUnit}  ·  ${zoomRatio.toFixed(1)}x`
        : `${data.xUnit} / ${data.yUnit}`;
    ctx.fillStyle = '#64748B';
    ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(rightInfo, plot.left + plot.width, legendY);

    ctx.restore();
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('dblclick', this.onDoubleClick);
  }
}
