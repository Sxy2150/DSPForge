import React from 'react';
import type { CursorReadout } from '../canvas/ScopeCanvas';
import { useI18n } from '../i18n/I18nContext';
import type { SignalMetrics } from '../types/signal';

interface MetricsBarProps {
  rawMetrics: SignalMetrics | null;
  filteredMetrics: SignalMetrics | null;
  computeMs: number;
  timeCursor: CursorReadout | null;
  freqCursor: CursorReadout | null;
}

function fmtHz(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(3)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

export const MetricsBar: React.FC<MetricsBarProps> = ({
  rawMetrics,
  filteredMetrics,
  computeMs,
  timeCursor,
  freqCursor,
}) => {
  const { t } = useI18n();
  const active = filteredMetrics ?? rawMetrics;

  return (
    <div className="h-9 shrink-0 bg-[#101520] border-b border-slate-800/90 px-3 flex items-center justify-between gap-4 overflow-x-auto text-[11px] font-mono select-none">
      <div className="flex items-center gap-4 shrink-0">
        {active ? (
          <>
            <span className="text-slate-400">
              {t('metricVpp')}:{' '}
              <strong className={filteredMetrics ? 'text-amber-300' : 'text-cyan-300'}>
                {active.vpp.toFixed(3)} V
              </strong>
            </span>
            <span className="text-slate-400">
              {t('metricRms')}:{' '}
              <strong className="text-slate-200">{active.rms.toFixed(3)} V</strong>
            </span>
            <span className="text-slate-400">
              {t('metricDc')}:{' '}
              <strong className="text-slate-200">{active.dc.toFixed(3)} V</strong>
            </span>
            <span className="text-slate-400">
              {t('metricPeak')}:{' '}
              <strong className="text-emerald-300">{fmtHz(active.dominantFreqHz)}</strong>
            </span>
            {active.snrDb !== null && (
              <span className="hidden lg:inline text-slate-400">
                {t('metricSnr')}:{' '}
                <strong className="text-slate-200">{active.snrDb.toFixed(1)} dB</strong>
              </span>
            )}
          </>
        ) : (
          <span className="text-slate-500">---</span>
        )}
      </div>

      <div className="flex items-center gap-4 shrink-0">
        {timeCursor?.enabled && (
          <span className="text-violet-300">
            Δt={timeCursor.deltaX.toFixed(2)} ms
            {timeCursor.deltaX > 1e-4 ? ` (${(1000 / timeCursor.deltaX).toFixed(1)} Hz)` : ''}
          </span>
        )}
        {freqCursor?.enabled && (
          <span className="text-rose-300">
            Δf={fmtHz(freqCursor.deltaX)}
            {freqCursor.deltaY !== null ? ` · Δy=${freqCursor.deltaY.toFixed(1)}` : ''}
          </span>
        )}
        <span className="text-slate-500">
          {t('metricCompute')}: <span className="text-slate-300">{computeMs.toFixed(1)} ms</span>
        </span>
      </div>
    </div>
  );
};
