import React, { useMemo, useRef } from 'react';
import { Code2, FileUp, Sparkles } from 'lucide-react';
import { buildAnalogTransfer, suggestAnalogParams } from '../dsp/analog';
import { parseSpiceNetlist, SPICE_TEMPLATES } from '../dsp/spice';
import { useI18n } from '../i18n/I18nContext';
import type {
  AnalogCircuitParams,
  AnalogTopology,
  FilterConfig,
  FilterFamily,
  FilterMode,
  SpiceDesignResult,
  WindowType,
} from '../types/signal';
import { formatFreq } from '../utils/format';
import { CircuitSchematic } from './CircuitSchematic';
import { NumericInput } from './NumericInput';

interface FilterPanelProps {
  config: FilterConfig;
  sampleRate: number;
  spiceFailure: SpiceDesignResult | null;
  onChange: (cfg: FilterConfig) => void;
  onOpenExport: () => void;
}

interface UnitOption {
  label: string;
  mult: number;
}

const OHM_UNITS: UnitOption[] = [
  { label: 'Ω', mult: 1 },
  { label: 'kΩ', mult: 1e3 },
  { label: 'MΩ', mult: 1e6 },
];

const FARAD_UNITS: UnitOption[] = [
  { label: 'pF', mult: 1e-12 },
  { label: 'nF', mult: 1e-9 },
  { label: 'µF', mult: 1e-6 },
  { label: 'mF', mult: 1e-3 },
];

const HENRY_UNITS: UnitOption[] = [
  { label: 'nH', mult: 1e-9 },
  { label: 'µH', mult: 1e-6 },
  { label: 'mH', mult: 1e-3 },
  { label: 'H', mult: 1 },
];

function bestUnitIndex(val: number, units: UnitOption[]): number {
  for (let i = units.length - 1; i >= 0; i--) {
    if (val >= units[i].mult * 0.999) return i;
  }
  return 0;
}

const ComponentInput: React.FC<{
  label: string;
  value: number;
  units: UnitOption[];
  accentClass: string;
  onChange: (val: number) => void;
}> = ({ label, value, units, accentClass, onChange }) => {
  const unitIdx = bestUnitIndex(value, units);
  const unit = units[unitIdx];
  const displayVal = Number((value / unit.mult).toPrecision(4));

  const minLog = Math.log10(units[0].mult);
  const maxLog = Math.log10(units[units.length - 1].mult * 100);
  const currLog = Math.max(minLog, Math.min(maxLog, Math.log10(Math.max(1e-15, value))));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-400">{label}</span>
        <div className="flex items-center gap-1">
          <NumericInput
            min={0.001}
            value={displayVal}
            onCommit={(n) => onChange(n * unit.mult)}
            className={`w-16 bg-[#0B0E14] border border-slate-700/80 rounded px-1.5 py-0.5 text-[11px] font-mono text-right ${accentClass}`}
          />
          <select
            value={unitIdx}
            onChange={(e) => {
              const nextUnit = units[Number(e.target.value)];
              onChange(displayVal * nextUnit.mult);
            }}
            className="bg-[#0B0E14] border border-slate-700/80 rounded px-1 py-0.5 text-[11px] font-mono text-slate-300"
          >
            {units.map((u, idx) => (
              <option key={u.label} value={idx}>
                {u.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <input
        type="range"
        min={minLog}
        max={maxLog}
        step={0.02}
        value={currLog}
        onChange={(e) => onChange(Math.pow(10, Number(e.target.value)))}
        className="w-full h-1.5"
      />
    </div>
  );
};

export const FilterPanel: React.FC<FilterPanelProps> = ({
  config,
  sampleRate,
  spiceFailure,
  onChange,
  onOpenExport,
}) => {
  const { locale, t } = useI18n();
  const spiceFileRef = useRef<HTMLInputElement>(null);

  const minHz = sampleRate < 1000 ? sampleRate * 0.002 : Math.round(sampleRate * 0.002);
  const maxHz = sampleRate < 1000 ? sampleRate * 0.49 : Math.floor(sampleRate * 0.49);
  const stepHz = sampleRate < 1000 ? sampleRate * 0.001 : Math.max(1, Math.round((maxHz - minHz) / 400));
  const isBand = config.mode === 'bandpass' || config.mode === 'bandstop';

  const analogSummary = useMemo(
    () => buildAnalogTransfer(config.analog),
    [config.analog],
  );

  const spiceParse = useMemo(() => {
    try {
      const parsed = parseSpiceNetlist(config.spice.netlist);
      return { parsed, error: null as string | null };
    } catch (err) {
      return {
        parsed: null,
        error: err instanceof Error ? err.message : 'Invalid SPICE netlist',
      };
    }
  }, [config.spice.netlist]);
  const spiceError = spiceFailure &&
    spiceFailure.netlist === config.spice.netlist &&
    spiceFailure.inputNode === config.spice.inputNode &&
    spiceFailure.outputNode === config.spice.outputNode &&
    spiceFailure.sampleRate === sampleRate ? spiceFailure.error : null;

  const update = (patch: Partial<FilterConfig>) => {
    const next = { ...config, ...patch };
    next.cutoffLowHz = Math.max(minHz, Math.min(maxHz, next.cutoffLowHz));
    next.cutoffHighHz = Math.max(minHz, Math.min(maxHz, next.cutoffHighHz));
    if (next.mode === 'bandpass' || next.mode === 'bandstop') {
      const gap = sampleRate < 1000 ? sampleRate * 0.01 : Math.round(sampleRate * 0.01);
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

  const updateAnalog = (patch: Partial<AnalogCircuitParams>) => {
    update({ analog: { ...config.analog, ...patch } });
  };

  const updateSpiceNetlist = (netlist: string) => {
    try {
      const parsed = parseSpiceNetlist(netlist);
      update({
        spice: {
          netlist,
          inputNode: parsed.nodes.includes(config.spice.inputNode)
            ? config.spice.inputNode
            : parsed.defaultInputNode,
          outputNode: parsed.nodes.includes(config.spice.outputNode)
            ? config.spice.outputNode
            : parsed.defaultOutputNode,
        },
      });
    } catch {
      update({ spice: { ...config.spice, netlist } });
    }
  };

  const handleSpiceFile = async (file: File) => {
    const text = await file.text();
    updateSpiceNetlist(text);
  };

  const handleFamilyChange = (family: FilterFamily) => {
    if (family === 'analog') {
      const outOfBand =
        analogSummary.fcHz < sampleRate * 0.002 || analogSummary.fcHz > sampleRate * 0.45;
      update({
        family,
        enabled: true,
        ...(outOfBand ? { analog: suggestAnalogParams(config.analog.topology, sampleRate) } : {}),
      });
      return;
    }
    if (family === 'spice') {
      update({ family, enabled: true });
      return;
    }
    const order =
      family === 'iir'
        ? Math.min(8, Math.max(1, config.order > 8 ? 4 : config.order))
        : Math.max(16, Math.min(128, config.order < 16 ? 48 : config.order));
    update({ family, order });
  };

  const handleTopologyChange = (topology: AnalogTopology) => {
    update({ analog: suggestAnalogParams(topology, sampleRate) });
  };

  const modes: Array<{ id: FilterMode; label: string }> = [
    { id: 'lowpass', label: t('lowpass') },
    { id: 'highpass', label: t('highpass') },
    { id: 'bandpass', label: t('bandpass') },
    { id: 'bandstop', label: t('bandstop') },
  ];

  const topologies: Array<{ id: AnalogTopology; label: string }> = [
    { id: 'rc-lp', label: t('topoRcLp') },
    { id: 'rc-hp', label: t('topoRcHp') },
    { id: 'rlc-lp', label: t('topoRlcLp') },
    { id: 'rlc-bp', label: t('topoRlcBp') },
    { id: 'rlc-bs', label: t('topoRlcBs') },
    { id: 'sallen-key-lp', label: t('topoSallenKey') },
  ];

  const clampedLow = Math.min(maxHz, Math.max(minHz, config.cutoffLowHz));
  const clampedHigh = Math.min(maxHz, Math.max(minHz, config.cutoffHighHz));

  const qVal = analogSummary.qFactor;
  const dampingLabel =
    qVal === null
      ? null
      : qVal > 0.78
        ? { text: t('dampingUnder'), cls: 'text-amber-300 bg-amber-500/15 border-amber-500/30' }
        : qVal >= 0.65
          ? { text: t('dampingCrit'), cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' }
          : { text: t('dampingOver'), cls: 'text-slate-300 bg-slate-800 border-slate-700' };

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

      {/* Architecture Selector: IIR / FIR / Analog / SPICE */}
      <div>
        <label className="block text-[11px] text-slate-400 mb-1">{t('filterFamily')}</label>
        <div className="grid grid-cols-4 gap-0.5 bg-[#0B0E14] p-0.5 rounded border border-slate-800">
          {(['iir', 'fir', 'analog', 'spice'] as const).map((fam) => (
            <button
              key={fam}
              type="button"
              onClick={() => handleFamilyChange(fam)}
              className={`py-1 px-1 rounded text-[10.5px] font-medium transition-colors ${
                config.family === fam
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {fam === 'iir'
                ? t('iirLabel')
                : fam === 'fir'
                  ? t('firLabel')
                  : fam === 'analog'
                    ? t('analogLabel')
                    : t('spiceLabel')}
            </button>
          ))}
        </div>
      </div>

      {config.family === 'spice' ? (
        <div className="space-y-2.5">
          {/* Template picker & file upload */}
          <div className="flex items-center gap-1.5">
            <select
              value=""
              onChange={(e) => {
                const tpl = SPICE_TEMPLATES.find((s) => s.id === e.target.value);
                if (tpl) updateSpiceNetlist(tpl.netlist);
              }}
              className="flex-1 bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-[11px] text-amber-300"
            >
              <option value="" disabled>
                {t('spiceTemplate')}...
              </option>
              {SPICE_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {locale === 'en' ? tpl.labelEn : tpl.labelZh}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => spiceFileRef.current?.click()}
              title={t('spiceImportBtn')}
              className="shrink-0 flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-cyan-300"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>.cir</span>
            </button>
            <input
              ref={spiceFileRef}
              type="file"
              accept=".cir,.sp,.net,.spice,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleSpiceFile(f);
                e.target.value = '';
              }}
            />
          </div>

          {/* Live SPICE editor */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              {t('spiceNetlistLabel')}
            </label>
            <textarea
              rows={7}
              spellCheck={false}
              value={config.spice.netlist}
              onChange={(e) => updateSpiceNetlist(e.target.value)}
              className={`w-full bg-[#0B0E14] border rounded p-2 text-[11px] font-mono text-emerald-200 leading-relaxed focus:outline-none ${
                spiceParse.error
                  ? 'border-rose-500/70'
                  : 'border-slate-700/80 focus:border-amber-400'
              }`}
            />
          </div>

          {spiceError && !spiceParse.error && (
            <p role="alert" className="text-[11px] text-rose-300">{spiceError}</p>
          )}
          {spiceParse.error ? (
            <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-[11px] font-mono text-rose-300">
              {spiceParse.error}
            </div>
          ) : (
            spiceParse.parsed && (
              <div className="space-y-2">
                <div className="px-2 py-1.5 rounded bg-[#0B0E14] border border-slate-800 flex items-center justify-between text-[10.5px] font-mono">
                  <span className="text-emerald-300">
                    ✓ {spiceParse.parsed.elements.length} {t('spiceSummaryElems')} ·{' '}
                    {spiceParse.parsed.nodes.length} {t('spiceSummaryNodes')}
                  </span>
                  <span className="text-slate-400">
                    {spiceParse.parsed.counts.r}R {spiceParse.parsed.counts.l}L{' '}
                    {spiceParse.parsed.counts.c}C
                    {spiceParse.parsed.counts.e > 0 ? ` ${spiceParse.parsed.counts.e}E` : ''}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      {t('spiceInputNode')}
                    </label>
                    <select
                      value={
                        spiceParse.parsed.nodes.includes(config.spice.inputNode)
                          ? config.spice.inputNode
                          : spiceParse.parsed.defaultInputNode
                      }
                      onChange={(e) =>
                        update({ spice: { ...config.spice, inputNode: e.target.value } })
                      }
                      className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-cyan-300"
                    >
                      {spiceParse.parsed.nodes.map((nd) => (
                        <option key={nd} value={nd}>
                          {nd}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      {t('spiceOutputNode')}
                    </label>
                    <select
                      value={
                        spiceParse.parsed.nodes.includes(config.spice.outputNode)
                          ? config.spice.outputNode
                          : spiceParse.parsed.defaultOutputNode
                      }
                      onChange={(e) =>
                        update({ spice: { ...config.spice, outputNode: e.target.value } })
                      }
                      className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-amber-300"
                    >
                      {spiceParse.parsed.nodes.map((nd) => (
                        <option key={nd} value={nd}>
                          V({nd})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )
          )}

          <p className="text-[10px] font-mono text-slate-500 leading-relaxed">
            {t('spiceSyntaxHint')}
          </p>
        </div>
      ) : config.family === 'analog' ? (
        <div className="space-y-2.5">
          {/* Topology dropdown + Auto-tune */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] text-slate-400">{t('analogTopology')}</label>
              <button
                type="button"
                onClick={() =>
                  update({ analog: suggestAnalogParams(config.analog.topology, sampleRate) })
                }
                className="flex items-center gap-1 text-[10px] font-medium text-cyan-300 hover:text-cyan-200"
              >
                <Sparkles className="w-3 h-3" />
                <span>{t('autoMatchFs')}</span>
              </button>
            </div>
            <select
              value={config.analog.topology}
              onChange={(e) => handleTopologyChange(e.target.value as AnalogTopology)}
              className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs text-amber-300"
            >
              {topologies.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {tp.label}
                </option>
              ))}
            </select>
          </div>

          <CircuitSchematic params={config.analog} />

          <div className="p-2 rounded bg-[#0B0E14] border border-slate-800 space-y-1.5 text-[11px] font-mono">
            <div className="flex justify-between">
              <span className="text-slate-500">{qVal !== null ? 'f₀' : 'fc'}</span>
              <span className="text-emerald-300 font-semibold">
                {formatFreq(analogSummary.fcHz)}
              </span>
            </div>
            {qVal !== null && (
              <div className="flex justify-between">
                <span className="text-slate-500">Q / BW</span>
                <span className="text-slate-200">
                  {qVal.toFixed(2)} · {formatFreq(analogSummary.bandwidthHz ?? 0)}
                </span>
              </div>
            )}
            {dampingLabel && (
              <div
                className={`text-[10px] text-center py-0.5 px-1.5 rounded border ${dampingLabel.cls}`}
              >
                {dampingLabel.text}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-1">
            <ComponentInput
              label={config.analog.topology === 'sallen-key-lp' ? t('resistorR1') : t('resistorR')}
              value={config.analog.rOhm}
              units={OHM_UNITS}
              accentClass="text-cyan-300"
              onChange={(rOhm) => updateAnalog({ rOhm })}
            />

            {config.analog.topology === 'sallen-key-lp' && (
              <ComponentInput
                label={t('resistorR2')}
                value={config.analog.r2Ohm}
                units={OHM_UNITS}
                accentClass="text-cyan-300"
                onChange={(r2Ohm) => updateAnalog({ r2Ohm })}
              />
            )}

            {(config.analog.topology === 'rlc-lp' ||
              config.analog.topology === 'rlc-bp' ||
              config.analog.topology === 'rlc-bs') && (
              <ComponentInput
                label={t('inductorL')}
                value={config.analog.lHenry}
                units={HENRY_UNITS}
                accentClass="text-emerald-300"
                onChange={(lHenry) => updateAnalog({ lHenry })}
              />
            )}

            <ComponentInput
              label={config.analog.topology === 'sallen-key-lp' ? t('capacitorC1') : t('capacitorC')}
              value={config.analog.cFarad}
              units={FARAD_UNITS}
              accentClass="text-amber-300"
              onChange={(cFarad) => updateAnalog({ cFarad })}
            />

            {config.analog.topology === 'sallen-key-lp' && (
              <ComponentInput
                label={t('capacitorC2')}
                value={config.analog.c2Farad}
                units={FARAD_UNITS}
                accentClass="text-amber-300"
                onChange={(c2Farad) => updateAnalog({ c2Farad })}
              />
            )}
          </div>
        </div>
      ) : (
        <>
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
                {config.order} (
                {config.family === 'fir'
                  ? `${config.order + 1} ${t('tapsUnit')}`
                  : `${Math.ceil(config.order / 2)} ${t('sosUnit')}`}
                )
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
        </>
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
