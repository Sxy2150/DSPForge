import React from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { FftConfig, WindowType } from '../types/signal';

interface FftPanelProps {
  config: FftConfig;
  onChange: (cfg: FftConfig) => void;
}

export const FftPanel: React.FC<FftPanelProps> = ({ config, onChange }) => {
  const { t } = useI18n();
  const update = (patch: Partial<FftConfig>) => onChange({ ...config, ...patch });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('fftSize')}</label>
          <select
            value={config.size}
            onChange={(e) => update({ size: Number(e.target.value) })}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200"
          >
            {[256, 512, 1024, 2048, 4096, 8192, 16384].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('windowFn')}</label>
          <select
            value={config.window}
            onChange={(e) => update({ window: e.target.value as WindowType })}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200"
          >
            <option value="hann">{t('winHann')}</option>
            <option value="hamming">{t('winHamming')}</option>
            <option value="blackman">{t('winBlackman')}</option>
            <option value="rectangular">{t('winRect')}</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-[11px] text-slate-400 mb-1">{t('scale')}</label>
        <div className="grid grid-cols-2 gap-1 bg-[#0B0E14] p-0.5 rounded border border-slate-800">
          {(['db', 'linear'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => update({ scale: sc })}
              className={`py-1 rounded text-xs font-mono transition-colors ${
                config.scale === sc
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {sc === 'db' ? t('scaleDb') : t('scaleLinear')}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
        <span>{t('showPeaks')}</span>
        <input
          type="checkbox"
          checked={config.showPeaks}
          onChange={(e) => update({ showPeaks: e.target.checked })}
          className="accent-cyan-400 rounded"
        />
      </label>

      <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
        <span>{t('showFilterCurve')}</span>
        <input
          type="checkbox"
          checked={config.showFilterResponse}
          onChange={(e) => update({ showFilterResponse: e.target.checked })}
          className="accent-emerald-400 rounded"
        />
      </label>
    </div>
  );
};
