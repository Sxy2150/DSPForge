import React from 'react';
import { Code2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import type { FilterConfig, FilterFamily, FilterMode, WindowType } from '../types/signal';
import { formatFreq } from '../utils/format';

interface FilterPanelProps {
  config: FilterConfig;
  sampleRate: number;
  onChange: (cfg: FilterConfig) => void;
  onOpenExport: () => void;
}

export const FilterPanel: React.FC<FilterPanelProps> = ({
  config,
  sampleRate,
  onChange,
  onOpenExport,
}) => {
  const { t } = useI18n();
  const minHz = Math.max(1, Math.round(sampleRate * 0.002));
  const maxHz = Math.max(minHz + 10, Math.floor(sampleRate * 0.49));
  const stepHz = Math.max(1, Math.round((maxHz - minHz) / 400));
  const isBand = config.mode === 'bandpass' || config.mode === 'bandstop';

  const update = (patch: Partial<FilterConfig>) => {
    const next = { ...config, ...patch };
    next.cutoffLowHz = Math.max(minHz, Math.min(maxHz, next.cutoffLowHz));
    next.cutoffHighHz = Math.max(minHz, Math.min(maxHz, next.cutoffHighHz));
    if (next.mode === 'bandpass' || next.mode === 'bandstop') {
      const gap = Math.max(5, Math.round(sampleRate * 0.01));
      if (next.cutoffHighHz < next.cutoffLowHz + gap) {
        if (patch.cutoffLowHz !== undefined) {
          next.cutoffHighHz = Math.min(maxHz, next.cutoffLowHz + gap);
          next.cutoffLowHz = Math.max(minHz, next.cutoffHighHz - gap);
        } else {
          next.cutoffLowHz = Math.max(minHz, next.cutoffHighHz - gap);
          next.cutoffHighHz = Math.min(maxHz, next.cutoffLowHz + gap);
        }
      }
    }
    onChange(next);
  };

  const handleFamilyChange = (family: FilterFamily) => {
    const order =
      family === 'iir'
        ? Math.min(8, Math.max(1, config.order > 8 ? 4 : config.order))
        : Math.max(16, Math.min(128, config.order < 16 ? 48 : config.order));
    update({ family, order });
  };

  const modes: Array<{ id: FilterMode; label: string }> = [
    { id: 'lowpass', label: t('lowpass') },
    { id: 'highpass', label: t('highpass') },
    { id: 'bandpass', label: t('bandpass') },
    { id: 'bandstop', label: t('bandstop') },
  ];

  const clampedLow = Math.min(maxHz, Math.max(minHz, Math.round(config.cutoffLowHz)));
  const clampedHigh = Math.min(maxHz, Math.max(minHz, Math.round(config.cutoffHighHz)));

  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between cursor-pointer">
        <span className="text-xs font-medium text-slate-200">{t('filterEnable')}</span>
        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          onClick={() => update({ enabled: !config.enabled })}
          className={`w-10 h-5 rounded-full transition-colors relative ${
            config.enabled ? 'bg-amber-500' : 'bg-slate-700'
          }`}
        >
          <span
            className={`absolute top-0.5 w-4 h-4 rounded-full bg-slate-950 transition-transform ${
              config.enabled ? 'left-5' : 'left-0.5'
            }`}
          />
        </button>
      </label>

      <div>
        <label className="block text-[11px] text-slate-400 mb-1">{t('filterFamily')}</label>
        <div className="grid grid-cols-2 gap-1 bg-[#0B0E14] p-0.5 rounded border border-slate-800">
          {(['iir', 'fir'] as const).map((fam) => (
            <button
              key={fam}
              type="button"
              onClick={() => handleFamilyChange(fam)}
              className={`py-1 px-1.5 rounded text-[11px] font-medium transition-colors ${
                config.family === fam
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {fam === 'iir' ? t('iirLabel') : t('firLabel')}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-[11px] text-slate-400 mb-1">{t('filterMode')}</label>
        <div className="grid grid-cols-2 gap-1">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => update({ mode: m.id })}
              className={`py-1 px-2 rounded text-[11px] border transition-colors ${
                config.mode === m.id
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-300 font-medium'
                  : 'bg-[#0B0E14] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="flex justify-between text-[11px] font-mono">
          <span className="text-slate-400">{t('order')}</span>
          <span className="text-amber-300">
            {config.order} ({config.family === 'fir' ? `${config.order + 1} ${t('tapsUnit')}` : `${Math.ceil(config.order / 2)} ${t('sosUnit')}`})
          </span>
        </div>
        <input
          type="range"
          min={config.family === 'iir' ? 1 : 8}
          max={config.family === 'iir' ? 8 : 160}
          step={config.family === 'iir' ? 1 : 2}
          value={config.order}
          onChange={(e) => update({ order: Number(e.target.value) })}
          className="w-full h-1.5"
        />
      </div>

      <div>
        <div className="flex justify-between text-[11px] font-mono">
          <span className="text-slate-400">{isBand ? t('cutoffLow') : t('cutoff')}</span>
          <span className="text-amber-300">{formatFreq(clampedLow)}</span>
        </div>
        <input
          type="range"
          min={minHz}
          max={maxHz}
          step={stepHz}
          value={clampedLow}
          onChange={(e) => update({ cutoffLowHz: Number(e.target.value) })}
          className="w-full h-1.5"
        />
      </div>

      {isBand && (
        <div>
          <div className="flex justify-between text-[11px] font-mono">
            <span className="text-slate-400">{t('cutoffHigh')}</span>
            <span className="text-amber-300">{formatFreq(clampedHigh)}</span>
          </div>
          <input
            type="range"
            min={minHz}
            max={maxHz}
            step={stepHz}
            value={clampedHigh}
            onChange={(e) => update({ cutoffHighHz: Number(e.target.value) })}
            className="w-full h-1.5"
          />
        </div>
      )}

      {config.family === 'fir' && (
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('firWindow')}</label>
          <select
            value={config.window}
            onChange={(e) => update({ window: e.target.value as WindowType })}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200"
          >
            <option value="hamming">{t('winHamming')}</option>
            <option value="hann">{t('winHann')}</option>
            <option value="blackman">{t('winBlackman')}</option>
            <option value="rectangular">{t('winRect')}</option>
          </select>
        </div>
      )}

      <button
        type="button"
        onClick={onOpenExport}
        className="w-full mt-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-xs font-medium text-cyan-300 transition-colors"
      >
        <Code2 className="w-3.5 h-3.5" />
        <span>{t('openExportCta')}</span>
      </button>
    </div>
  );
};
