import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ScopeCanvas, type CursorReadout, type InterpMode } from '../canvas/ScopeCanvas';
import { useI18n } from '../i18n/I18nContext';
import type { DspResponse, FftConfig, TriggerConfig, TriggerMode, TriggerStatus } from '../types/signal';
import { pickTimeAxisScale } from '../utils/format';

export interface ViewportHandle {
  pushFrame: (res: DspResponse, fftConfig: FftConfig) => void;
  clear: () => void;
  resetZoom: () => void;
}

interface ViewportProps {
  cursorsEnabled: boolean;
  triggerConfig: TriggerConfig;
  triggerStatus: TriggerStatus | null;
  onTriggerChange: (cfg: TriggerConfig) => void;
  onTimeCursor: (c: CursorReadout) => void;
  onFreqCursor: (c: CursorReadout) => void;
}

export const Viewport = React.forwardRef<ViewportHandle, ViewportProps>(
  ({ cursorsEnabled, triggerConfig, triggerStatus, onTriggerChange, onTimeCursor, onFreqCursor }, ref) => {
    const { t } = useI18n();
    const timeCanvasRef = useRef<HTMLCanvasElement>(null);
    const freqCanvasRef = useRef<HTMLCanvasElement>(null);
    const timeScopeRef = useRef<ScopeCanvas | null>(null);
    const freqScopeRef = useRef<ScopeCanvas | null>(null);

    const [splitPct, setSplitPct] = useState(50);
    const [interpMode, setInterpMode] = useState<InterpMode>('auto');
    const containerRef = useRef<HTMLDivElement>(null);
    const draggingSplit = useRef(false);

    useEffect(() => {
      if (timeCanvasRef.current) {
        timeScopeRef.current = new ScopeCanvas(timeCanvasRef.current, onTimeCursor);
      }
      if (freqCanvasRef.current) {
        freqScopeRef.current = new ScopeCanvas(freqCanvasRef.current, onFreqCursor);
      }
      return () => {
        timeScopeRef.current?.dispose();
        freqScopeRef.current?.dispose();
        timeScopeRef.current = null;
        freqScopeRef.current = null;
      };
    }, [onTimeCursor, onFreqCursor]);

    useEffect(() => {
      timeScopeRef.current?.setCursorsEnabled(cursorsEnabled);
      freqScopeRef.current?.setCursorsEnabled(cursorsEnabled);
    }, [cursorsEnabled]);

    useEffect(() => {
      timeScopeRef.current?.setInterpMode(interpMode);
    }, [interpMode]);

    useEffect(() => {
      const onMove = (e: PointerEvent) => {
        if (!draggingSplit.current || !containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        const pct = ((e.clientY - rect.top) / rect.height) * 100;
        setSplitPct(Math.max(25, Math.min(75, pct)));
      };
      const onUp = () => {
        draggingSplit.current = false;
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
    }, []);

    useImperativeHandle(ref, () => ({
      pushFrame(res: DspResponse, fftConfig: FftConfig) {
        const durationSec =
          res.rawSamples.length > 1
            ? (res.rawSamples.length - 1) / Math.max(1, res.sampleRate)
            : 1e-3;
        const timeScale = pickTimeAxisScale(durationSec);

        timeScopeRef.current?.updateData({
          domain: 'time',
          xMin: 0,
          xMax: durationSec * timeScale.factor,
          xUnit: timeScale.unit,
          yUnit: 'V',
          emptyText: t('waitingSignal'),
          primary: res.rawSamples,
          secondary: res.filteredSamples,
          triggerStatus: res.triggerStatus,
          primaryLabel: t('rawSignal'),
          secondaryLabel: t('filteredSignal'),
        });

        const nyquist = res.sampleRate / 2;
        const isDb = fftConfig.scale === 'db';
        const activePeaks = fftConfig.showPeaks
          ? res.filteredPeaks ?? res.rawPeaks
          : null;

        freqScopeRef.current?.updateData({
          domain: 'frequency',
          xMin: 0,
          xMax: nyquist,
          xUnit: 'Hz',
          yUnit: isDb ? 'dB' : 'V',
          emptyText: t('waitingSignal'),
          fixedYRange: isDb ? [-100, 12] : undefined,
          primary: isDb ? res.rawMagDb : res.rawMagLinear,
          secondary: isDb ? res.filteredMagDb : res.filteredMagLinear,
          overlay:
            isDb && fftConfig.showFilterResponse ? res.filterResponseDb : null,
          peaks: activePeaks,
          primaryLabel: t('rawSignal'),
          secondaryLabel: t('filteredSignal'),
          overlayLabel: t('filterResp'),
        });
      },
      clear() {
        timeScopeRef.current?.clear(t('waitingSignal'));
        freqScopeRef.current?.clear(t('waitingSignal'));
      },
      resetZoom() {
        timeScopeRef.current?.resetZoom();
        freqScopeRef.current?.resetZoom();
      },
    }));

    return (
      <div ref={containerRef} className="flex-1 flex flex-col min-h-0 bg-[#0B0E14] select-none">
        {/* Time Domain Pane */}
        <div style={{ height: `${splitPct}%` }} className="relative min-h-[140px] flex flex-col">
          <div className="px-3 py-1 bg-[#0E131D] border-b border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-semibold text-slate-300 tracking-wide uppercase shrink-0">
                {t('timeDomain')}
              </span>

              {/* Oscilloscope Edge Trigger Bar */}
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                <span
                  className={`px-1.5 py-0.5 rounded border ${
                    triggerConfig.mode === 'off'
                      ? 'bg-slate-800/80 border-slate-700 text-slate-400'
                      : triggerStatus?.triggered
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  }`}
                >
                  {triggerConfig.mode === 'off'
                    ? t('trigOff')
                    : triggerStatus?.triggered
                      ? t('trigLocked')
                      : t('trigWait')}
                </span>

                <select
                  value={triggerConfig.mode}
                  onChange={(e) =>
                    onTriggerChange({ ...triggerConfig, mode: e.target.value as TriggerMode })
                  }
                  className="bg-[#0B0E14] border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] text-amber-300"
                >
                  <option value="rising">{t('trigRising')}</option>
                  <option value="falling">{t('trigFalling')}</option>
                  <option value="off">{t('trigOff')}</option>
                </select>

                {triggerConfig.mode !== 'off' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onTriggerChange({
                          ...triggerConfig,
                          autoLevel: !triggerConfig.autoLevel,
                          level: triggerStatus ? Number(triggerStatus.level.toFixed(2)) : 0,
                        })
                      }
                      className={`px-1.5 py-0.5 rounded border transition-colors ${
                        triggerConfig.autoLevel
                          ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                          : 'bg-[#0B0E14] border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('trigAuto')}
                    </button>

                    {!triggerConfig.autoLevel && (
                      <input
                        type="number"
                        step={0.1}
                        value={triggerConfig.level}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            onTriggerChange({ ...triggerConfig, level: v });
                          }
                        }}
                        title="Trigger Level (V)"
                        className="w-14 bg-[#0B0E14] border border-slate-700/80 rounded px-1 py-0.5 text-[10px] text-amber-200 text-right"
                      />
                    )}
                  </>
                )}

                <span className="text-slate-700">|</span>

                {/* Vertical Y-Axis Scale Controls */}
                <button
                  type="button"
                  onClick={() => timeScopeRef.current?.zoomY(0.75)}
                  title="Zoom Y In"
                  className="px-1.5 py-0.5 rounded bg-[#0B0E14] border border-slate-700/80 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  Y+
                </button>
                <button
                  type="button"
                  onClick={() => timeScopeRef.current?.zoomY(1.35)}
                  title="Zoom Y Out"
                  className="px-1.5 py-0.5 rounded bg-[#0B0E14] border border-slate-700/80 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  Y-
                </button>
                <button
                  type="button"
                  onClick={() => timeScopeRef.current?.resetYZoom()}
                  className="px-1.5 py-0.5 rounded bg-[#0B0E14] border border-slate-700/80 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  {t('autoY')}
                </button>

                <select
                  value={interpMode}
                  onChange={(e) => setInterpMode(e.target.value as InterpMode)}
                  className="bg-[#0B0E14] border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] text-cyan-300"
                >
                  <option value="auto">{t('interpAuto')}</option>
                  <option value="sinx">{t('interpSinx')}</option>
                  <option value="linear">{t('interpLinear')}</option>
                </select>
              </div>
            </div>

            <span className="hidden md:inline text-[10px] font-mono text-slate-500 shrink-0">
              {t('zoomHint')}
            </span>
          </div>
          <div className="flex-1 relative min-h-0">
            <canvas ref={timeCanvasRef} className="w-full h-full block" />
          </div>
        </div>

        {/* Resizer Handle */}
        <div
          onPointerDown={() => {
            draggingSplit.current = true;
          }}
          className="h-1.5 bg-[#101520] hover:bg-cyan-500/40 border-y border-slate-800 cursor-row-resize transition-colors shrink-0"
        />

        {/* Frequency Domain Pane */}
        <div
          style={{ height: `${100 - splitPct}%` }}
          className="relative min-h-[140px] flex flex-col"
        >
          <div className="px-3 py-1 bg-[#0E131D] border-b border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-300 tracking-wide uppercase">
              {t('freqDomain')}
            </span>
            <span className="text-[10px] font-mono text-slate-500">{t('fftSubtitle')}</span>
          </div>
          <div className="flex-1 relative min-h-0">
            <canvas ref={freqCanvasRef} className="w-full h-full block" />
          </div>
        </div>
      </div>
    );
  },
);

Viewport.displayName = 'Viewport';
