import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ScopeCanvas, type CursorReadout } from '../canvas/ScopeCanvas';
import { useI18n } from '../i18n/I18nContext';
import type { DspResponse, FftConfig } from '../types/signal';
import { pickTimeAxisScale } from '../utils/format';

export interface ViewportHandle {
  pushFrame: (res: DspResponse, fftConfig: FftConfig) => void;
  resetZoom: () => void;
}

interface ViewportProps {
  cursorsEnabled: boolean;
  onTimeCursor: (c: CursorReadout) => void;
  onFreqCursor: (c: CursorReadout) => void;
}

export const Viewport = React.forwardRef<ViewportHandle, ViewportProps>(
  ({ cursorsEnabled, onTimeCursor, onFreqCursor }, ref) => {
    const { t } = useI18n();
    const timeCanvasRef = useRef<HTMLCanvasElement>(null);
    const freqCanvasRef = useRef<HTMLCanvasElement>(null);
    const timeScopeRef = useRef<ScopeCanvas | null>(null);
    const freqScopeRef = useRef<ScopeCanvas | null>(null);

    const [splitPct, setSplitPct] = useState(50);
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
      resetZoom() {
        timeScopeRef.current?.resetZoom();
        freqScopeRef.current?.resetZoom();
      },
    }));

    return (
      <div ref={containerRef} className="flex-1 flex flex-col min-h-0 bg-[#0B0E14] select-none">
        {/* Time Domain Pane */}
        <div style={{ height: `${splitPct}%` }} className="relative min-h-[140px] flex flex-col">
          <div className="px-3 py-1 bg-[#0E131D] border-b border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-300 tracking-wide uppercase">
              {t('timeDomain')}
            </span>
            <span className="text-[10px] font-mono text-slate-500">{t('zoomHint')}</span>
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
