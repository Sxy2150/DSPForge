import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Plug, PlugZap, Plus, Power, Trash2, Upload } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import {
  FORMULA_EXAMPLES,
  GENERATOR_PRESETS,
  SAMPLE_RATE_OPTIONS,
  validateFormula,
  type GeneratorConfig,
  type GeneratorPreset,
  type ModulationMode,
  type SignalComponent,
  type WaveformType,
} from '../sources/generator';
import type { ParsedFileSignal } from '../sources/fileParser';
import { isWebSerialSupported } from '../sources/serial';
import type { SerialProtocol, SignalSourceKind } from '../types/signal';
import { formatFreq, formatSampleRate } from '../utils/format';

interface SourcePanelProps {
  sourceKind: SignalSourceKind;
  generatorConfig: GeneratorConfig;
  onGeneratorChange: (cfg: GeneratorConfig) => void;
  onApplyPreset: (preset: GeneratorPreset) => void;
  parsedFile: ParsedFileSignal | null;
  selectedChannel: number;
  fileSampleRate: number;
  fileError: string | null;
  onFileSelected: (file: File) => void;
  onChannelChange: (ch: number) => void;
  onFileSampleRateChange: (fs: number) => void;
  serialConnected: boolean;
  serialBaud: number;
  serialProtocol: SerialProtocol;
  serialFs: number;
  serialChannel: number;
  serialChannelsDetected: number;
  serialDropped: number;
  serialBuffered: number;
  serialError: string | null;
  onSerialBaudChange: (baud: number) => void;
  onSerialProtocolChange: (proto: SerialProtocol) => void;
  onSerialFsChange: (fs: number) => void;
  onSerialChannelChange: (ch: number) => void;
  onSerialToggleConnect: () => void;
}

export const SourcePanel: React.FC<SourcePanelProps> = (props) => {
  const { locale, t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>('noisy-dual');

  const formulaError = useMemo(
    () =>
      props.generatorConfig.mode === 'formula'
        ? validateFormula(props.generatorConfig.formulaExpr)
        : null,
    [props.generatorConfig.mode, props.generatorConfig.formulaExpr],
  );

  if (props.sourceKind === 'generator') {
    const cfg = props.generatorConfig;
    const minFreq = Math.max(1, Math.round(cfg.sampleRate * 0.001));
    const nyquist = Math.max(minFreq + 10, Math.floor(cfg.sampleRate * 0.48));
    const freqStep = Math.max(1, Math.round((nyquist - minFreq) / 400));

    const update = (patch: Partial<GeneratorConfig>) => {
      setActivePresetId('custom');
      props.onGeneratorChange({ ...cfg, ...patch });
    };

    const resetToCleanCustom = () => {
      setActivePresetId('custom');
      props.onGeneratorChange({
        ...cfg,
        outputEnabled: true,
        mode: 'components',
        components: [
          {
            id: `c${Date.now()}`,
            enabled: true,
            wave: 'sine',
            freqHz: Math.min(nyquist, Math.max(minFreq, Math.round(cfg.sampleRate * 0.05))),
            ampPeak: 1.0,
            phaseDeg: 0,
            duty: 0.5,
          },
        ],
        noiseAmp: 0,
        dcOffset: 0,
        hum50Hz: false,
        burstEnabled: false,
      });
    };

    const handleSampleRateChange = (nextFs: number) => {
      const scale = nextFs / Math.max(10, cfg.sampleRate);
      const clamp = (f: number) =>
        Math.max(1, Math.min(Math.floor(nextFs * 0.48), Math.round(f * scale)));
      update({
        sampleRate: nextFs,
        components: cfg.components.map((c) => ({ ...c, freqHz: clamp(c.freqHz) })),
        carrierFreqHz: clamp(cfg.carrierFreqHz),
        modFreqHz: Math.max(1, Math.min(Math.floor(nextFs * 0.12), Math.round(cfg.modFreqHz * scale))),
        fmDeviationHz: Math.max(
          1,
          Math.min(Math.floor(nextFs * 0.15), Math.round(cfg.fmDeviationHz * scale)),
        ),
        chirpStartHz: clamp(cfg.chirpStartHz),
        chirpEndHz: clamp(cfg.chirpEndHz),
      });
    };

    const updateComponent = (id: string, patch: Partial<SignalComponent>) => {
      update({
        components: cfg.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      });
    };

    const addComponent = () => {
      if (cfg.components.length >= 6) return;
      const nextIdx = cfg.components.length + 1;
      const newFreq = Math.min(nyquist, Math.max(minFreq, Math.round(cfg.sampleRate * 0.06 * nextIdx)));
      update({
        components: [
          ...cfg.components,
          {
            id: `c${Date.now()}`,
            enabled: true,
            wave: 'sine',
            freqHz: newFreq,
            ampPeak: 0.4,
            phaseDeg: 0,
            duty: 0.5,
          },
        ],
      });
    };

    const removeComponent = (id: string) => {
      if (cfg.components.length <= 1) return;
      update({ components: cfg.components.filter((c) => c.id !== id) });
    };

    const modes: Array<{ id: ModulationMode; label: string }> = [
      { id: 'components', label: t('modeTones') },
      { id: 'am', label: t('modeAm') },
      { id: 'fm', label: t('modeFm') },
      { id: 'chirp', label: t('modeChirp') },
      { id: 'formula', label: t('modeFormula') },
    ];

    const waves: Array<{ id: WaveformType; label: string }> = [
      { id: 'sine', label: t('waveSine') },
      { id: 'square', label: t('waveSquare') },
      { id: 'triangle', label: t('waveTriangle') },
      { id: 'sawtooth', label: t('waveSawtooth') },
      { id: 'pulse', label: t('wavePulse') },
      { id: 'sinc', label: t('waveSinc') },
    ];

    const renderFreqControl = (
      label: string,
      value: number,
      min: number,
      max: number,
      onVal: (v: number) => void,
    ) => {
      const clamped = Math.min(max, Math.max(min, Math.round(value)));
      return (
        <div>
          <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono mb-0.5">
            <span className="text-slate-400 truncate">{label}</span>
            <span className="text-cyan-300 shrink-0">{formatFreq(clamped)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="range"
              min={min}
              max={max}
              step={Math.max(1, Math.round((max - min) / 400))}
              value={clamped}
              onChange={(e) => onVal(Number(e.target.value))}
              className="flex-1 h-1.5"
            />
            <input
              type="number"
              min={min}
              max={max}
              value={clamped}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) onVal(Math.min(max, Math.max(min, n)));
              }}
              title="Hz"
              className="w-20 bg-[#0B0E14] border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] font-mono text-slate-200 text-right"
            />
          </div>
        </div>
      );
    };

    return (
      <div className="space-y-3">
        {/* Real Bench Front-Panel Output Switch + Load Impedance */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => update({ outputEnabled: !cfg.outputEnabled })}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-mono font-semibold border transition-colors ${
              cfg.outputEnabled
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-500'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{cfg.outputEnabled ? t('outputOn') : t('outputOff')}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              update({ outputLoad: cfg.outputLoad === 'highz' ? '50ohm' : 'highz' })
            }
            className={`px-2 py-1.5 rounded-md text-[11px] font-mono border transition-colors ${
              cfg.outputLoad === '50ohm'
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#0B0E14] border-slate-700/80 text-slate-300 hover:border-slate-500'
            }`}
          >
            {cfg.outputLoad === '50ohm' ? t('load50Ohm') : t('loadHighZ')}
          </button>
        </div>

        {/* Presets */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] text-slate-400">{t('preset')}</label>
            <button
              type="button"
              onClick={resetToCleanCustom}
              className="text-[10px] font-mono text-slate-400 hover:text-cyan-300 transition-colors"
            >
              {t('resetCustom')}
            </button>
          </div>
          <select
            value={activePresetId}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'custom') {
                resetToCleanCustom();
                return;
              }
              const found = GENERATOR_PRESETS.find((p) => p.id === val);
              if (found) {
                setActivePresetId(found.id);
                props.onApplyPreset(found);
              }
            }}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200"
          >
            <option value="custom">{t('presetCustom')}</option>
            {GENERATOR_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {locale === 'en' ? p.labelEn : p.labelZh}
              </option>
            ))}
          </select>
        </div>

        {/* Sample rate & buffer length */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">{t('sampleRate')}</label>
            <select
              value={cfg.sampleRate}
              onChange={(e) => handleSampleRateChange(Number(e.target.value))}
              className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-cyan-300"
            >
              {SAMPLE_RATE_OPTIONS.map((fs) => (
                <option key={fs} value={fs}>
                  {formatSampleRate(fs)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">{t('windowSamples')}</label>
            <select
              value={cfg.numSamples}
              onChange={(e) => update({ numSamples: Number(e.target.value) })}
              className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200"
            >
              {[1024, 2048, 4096, 8192, 16384].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Signal Mode Selector */}
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('genMode')}</label>
          <div className="grid grid-cols-3 gap-1">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.id === 'am' || m.id === 'fm') {
                    // Auto-pick clean textbook oversampling ratio (10 pts/carrier, ~6-8 envelope lobes)
                    // if current carrier/mod frequencies are out of a clean visual ratio for current fs
                    const needCleanCarrier =
                      cfg.carrierFreqHz > cfg.sampleRate * 0.2 ||
                      cfg.carrierFreqHz < cfg.sampleRate * 0.03;
                    const nextCarrier = needCleanCarrier
                      ? Math.round(cfg.sampleRate * 0.08)
                      : cfg.carrierFreqHz;
                    const needCleanMod =
                      cfg.modFreqHz > nextCarrier * 0.15 ||
                      cfg.modFreqHz < cfg.sampleRate * 0.0008;
                    const nextMod = needCleanMod
                      ? Math.max(1, Math.round(cfg.sampleRate * 0.0025))
                      : cfg.modFreqHz;
                    update({
                      mode: m.id,
                      carrierFreqHz: nextCarrier,
                      modFreqHz: nextMod,
                      fmDeviationHz: Math.max(nextMod * 2, Math.round(cfg.sampleRate * 0.015)),
                    });
                  } else {
                    update({ mode: m.id });
                  }
                }}
                className={`py-1 px-1.5 rounded text-[11px] border transition-colors ${
                  cfg.mode === m.id
                    ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300 font-medium'
                    : 'bg-[#0B0E14] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mode: Multi-Component Stack */}
        {cfg.mode === 'components' && (
          <div className="space-y-2 pt-1 border-t border-slate-800/80">
            {cfg.components.map((comp, idx) => (
              <div
                key={comp.id}
                className={`p-2 rounded-md border space-y-1.5 ${
                  comp.enabled
                    ? 'bg-[#0B0E14] border-slate-800'
                    : 'bg-[#0B0E14]/50 border-slate-800/50 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <label className="flex items-center gap-1.5 text-[11px] font-mono text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comp.enabled}
                      onChange={(e) => updateComponent(comp.id, { enabled: e.target.checked })}
                      className="accent-cyan-400 rounded"
                    />
                    <span>CH{idx + 1}</span>
                  </label>

                  <div className="flex items-center gap-1">
                    <select
                      value={comp.wave}
                      onChange={(e) =>
                        updateComponent(comp.id, { wave: e.target.value as WaveformType })
                      }
                      className="bg-[#131A27] border border-slate-700/80 rounded px-1.5 py-0.5 text-[10.5px] text-cyan-300"
                    >
                      {waves.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.label}
                        </option>
                      ))}
                    </select>

                    {cfg.components.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeComponent(comp.id)}
                        className="p-0.5 text-slate-500 hover:text-rose-400"
                        title="Remove"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {renderFreqControl(t('freqShort'), comp.freqHz, minFreq, nyquist, (v) =>
                  updateComponent(comp.id, { freqHz: v }),
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-slate-400">
                      <span>{t('ampShort')}</span>
                      <span className="text-slate-200">{(comp.ampPeak * 2).toFixed(2)} Vpp</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.05}
                      value={comp.ampPeak}
                      onChange={(e) =>
                        updateComponent(comp.id, { ampPeak: Number(e.target.value) })
                      }
                      className="w-full h-1.5"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-slate-400">
                      <span>{t('phaseDeg')}</span>
                      <span className="text-slate-200">{comp.phaseDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={comp.phaseDeg}
                      onChange={(e) =>
                        updateComponent(comp.id, { phaseDeg: Number(e.target.value) })
                      }
                      className="w-full h-1.5"
                    />
                  </div>
                </div>

                {(comp.wave === 'square' || comp.wave === 'pulse') && (
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-slate-400">
                      <span>{t('dutyCycle')}</span>
                      <span className="text-cyan-300">{Math.round(comp.duty * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.95}
                      step={0.05}
                      value={comp.duty}
                      onChange={(e) => updateComponent(comp.id, { duty: Number(e.target.value) })}
                      className="w-full h-1.5"
                    />
                  </div>
                )}
              </div>
            ))}

            {cfg.components.length < 6 && (
              <button
                type="button"
                onClick={addComponent}
                className="w-full flex items-center justify-center gap-1 py-1 rounded border border-dashed border-slate-700 hover:border-cyan-500/60 text-[11px] text-cyan-300 hover:bg-cyan-500/5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('addComponent')}</span>
              </button>
            )}
          </div>
        )}

        {/* Mode: AM / FM */}
        {(cfg.mode === 'am' || cfg.mode === 'fm') && (
          <div className="space-y-2.5 pt-1 border-t border-slate-800/80">
            {renderFreqControl(t('carrierFreq'), cfg.carrierFreqHz, minFreq, nyquist, (v) =>
              update({ carrierFreqHz: v }),
            )}
            {renderFreqControl(
              t('modFreq'),
              cfg.modFreqHz,
              Math.max(1, Math.round(cfg.sampleRate * 0.0005)),
              Math.max(10, Math.floor(cfg.sampleRate * 0.15)),
              (v) => update({ modFreqHz: v }),
            )}

            {cfg.mode === 'am' ? (
              <div>
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-slate-400">{t('amDepth')}</span>
                  <span className="text-cyan-300">{Math.round(cfg.amDepth * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={cfg.amDepth}
                  onChange={(e) => update({ amDepth: Number(e.target.value) })}
                  className="w-full h-1.5"
                />
              </div>
            ) : (
              renderFreqControl(
                t('fmDeviation'),
                cfg.fmDeviationHz,
                Math.max(1, Math.round(cfg.sampleRate * 0.001)),
                Math.max(10, Math.floor(cfg.sampleRate * 0.18)),
                (v) => update({ fmDeviationHz: v }),
              )
            )}

            <div>
              <div className="flex justify-between text-[11px] font-mono">
                <span className="text-slate-400">{t('carrierAmp')}</span>
                <span className="text-slate-200">{cfg.carrierAmp.toFixed(2)} V</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={2}
                step={0.05}
                value={cfg.carrierAmp}
                onChange={(e) => update({ carrierAmp: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>
          </div>
        )}

        {/* Mode: Chirp */}
        {cfg.mode === 'chirp' && (
          <div className="space-y-2.5 pt-1 border-t border-slate-800/80">
            {renderFreqControl(t('chirpStart'), cfg.chirpStartHz, minFreq, nyquist - freqStep, (v) =>
              update({ chirpStartHz: v }),
            )}
            {renderFreqControl(t('chirpEnd'), cfg.chirpEndHz, minFreq + freqStep, nyquist, (v) =>
              update({ chirpEndHz: v }),
            )}
          </div>
        )}

        {/* Mode: Custom Math Formula */}
        {cfg.mode === 'formula' && (
          <div className="space-y-2 pt-1 border-t border-slate-800/80">
            <div className="flex items-center justify-between">
              <label className="text-[11px] text-slate-300 font-medium">{t('formulaLabel')}</label>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) update({ formulaExpr: e.target.value });
                }}
                className="bg-[#0B0E14] border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] text-cyan-300"
              >
                <option value="" disabled>
                  {t('formulaExamples')}
                </option>
                {FORMULA_EXAMPLES.map((ex) => (
                  <option key={ex.expr} value={ex.expr}>
                    {locale === 'en' ? ex.labelEn : ex.labelZh}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={3}
              spellCheck={false}
              value={cfg.formulaExpr}
              onChange={(e) => update({ formulaExpr: e.target.value })}
              className={`w-full bg-[#0B0E14] border rounded p-2 text-[11px] font-mono text-cyan-200 leading-relaxed focus:outline-none ${
                formulaError ? 'border-rose-500/70' : 'border-slate-700/80 focus:border-cyan-400'
              }`}
            />

            {formulaError ? (
              <p className="text-[10.5px] text-rose-300 font-mono">{formulaError}</p>
            ) : (
              <p className="text-[10px] text-slate-500 font-mono leading-relaxed">
                {t('formulaHint')}
              </p>
            )}
          </div>
        )}

        {/* Common Bias / Noise / Burst / 50Hz */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>{t('noise')}</span>
                <span className="text-slate-200">{cfg.noiseAmp.toFixed(2)}V</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.02}
                value={cfg.noiseAmp}
                onChange={(e) => update({ noiseAmp: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>{t('dcOffset')}</span>
                <span className="text-slate-200">{cfg.dcOffset.toFixed(2)}V</span>
              </div>
              <input
                type="range"
                min={-1.5}
                max={1.5}
                step={0.05}
                value={cfg.dcOffset}
                onChange={(e) => update({ dcOffset: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>
          </div>

          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>{t('burstMode')}</span>
            <input
              type="checkbox"
              checked={cfg.burstEnabled}
              onChange={(e) => update({ burstEnabled: e.target.checked })}
              className="accent-cyan-400 rounded"
            />
          </label>

          {cfg.burstEnabled && (
            <div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>{t('burstDuty')}</span>
                <span className="text-cyan-300">{Math.round(cfg.burstDuty * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={cfg.burstDuty}
                onChange={(e) => update({ burstDuty: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>
          )}

          {cfg.sampleRate <= 100_000 && (
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>{t('hum50')}</span>
              <input
                type="checkbox"
                checked={cfg.hum50Hz}
                onChange={(e) => update({ hum50Hz: e.target.checked })}
                className="accent-cyan-400 rounded"
              />
            </label>
          )}
        </div>
      </div>
    );
  }

  if (props.sourceKind === 'file') {
    return (
      <div className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) props.onFileSelected(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
            dragActive
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-slate-700 bg-[#0B0E14] hover:border-slate-500'
          }`}
        >
          <Upload className="w-5 h-5 mx-auto mb-1.5 text-cyan-400" />
          <p className="text-xs font-medium text-slate-200">{t('dropFileTitle')}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{t('dropFileSub')}</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,.wav"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) props.onFileSelected(file);
              e.target.value = '';
            }}
          />
        </div>

        {props.fileError && (
          <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {props.fileError}
          </div>
        )}

        {props.parsedFile && (
          <div className="p-2.5 rounded bg-[#0B0E14] border border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono text-cyan-300 truncate">{props.parsedFile.fileName}</span>
              <span className="uppercase text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                {props.parsedFile.format}
              </span>
            </div>

            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>{t('samplesLoaded')}</span>
              <span className="text-slate-200">
                {props.parsedFile.totalSamples.toLocaleString()}
              </span>
            </div>

            {props.parsedFile.channels.length > 1 && (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">{t('channel')}</label>
                <select
                  value={props.selectedChannel}
                  onChange={(e) => props.onChannelChange(Number(e.target.value))}
                  className="w-full bg-[#101520] border border-slate-700 rounded px-2 py-1 text-xs font-mono text-slate-200"
                >
                  {props.parsedFile.channelNames.map((name, idx) => (
                    <option key={name + idx} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {t('sampleRate')} (Hz)
                {props.parsedFile.inferredSampleRate ? ` · ${t('inferredFs')}` : ''}
              </label>
              <input
                type="number"
                min={10}
                max={200_000_000}
                value={props.fileSampleRate}
                onChange={(e) => props.onFileSampleRateChange(Math.max(10, Number(e.target.value)))}
                className="w-full bg-[#101520] border border-slate-700 rounded px-2 py-1 text-xs font-mono text-slate-200"
              />
            </div>

            {props.parsedFile.truncated && (
              <p className="text-[11px] text-amber-300">{t('truncatedWarn')}</p>
            )}
          </div>
        )}
      </div>
    );
  }

  // WebSerial Panel
  const supported = isWebSerialSupported();

  return (
    <div className="space-y-3">
      {!supported && (
        <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>{t('serialUnsupported')}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('baudRate')}</label>
          <select
            disabled={props.serialConnected}
            value={props.serialBaud}
            onChange={(e) => props.onSerialBaudChange(Number(e.target.value))}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200 disabled:opacity-50"
          >
            {[9600, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('protocol')}</label>
          <select
            disabled={props.serialConnected}
            value={props.serialProtocol}
            onChange={(e) => props.onSerialProtocolChange(e.target.value as SerialProtocol)}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200 disabled:opacity-50"
          >
            <option value="firewater">{t('protoFirewater')}</option>
            <option value="justfloat">{t('protoJustfloat')}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('assumedFs')}</label>
          <input
            type="number"
            min={10}
            max={10_000_000}
            value={props.serialFs}
            onChange={(e) => props.onSerialFsChange(Math.max(10, Number(e.target.value)))}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('channel')}</label>
          <select
            value={props.serialChannel}
            onChange={(e) => props.onSerialChannelChange(Number(e.target.value))}
            className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200"
          >
            {Array.from({ length: Math.max(1, props.serialChannelsDetected) }, (_, i) => (
              <option key={i} value={i}>
                CH{i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="button"
        disabled={!supported}
        onClick={props.onSerialToggleConnect}
        className={`w-full flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-colors disabled:opacity-40 ${
          props.serialConnected
            ? 'bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200'
            : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
        }`}
      >
        {props.serialConnected ? (
          <>
            <PlugZap className="w-3.5 h-3.5" />
            <span>{t('disconnectSerial')}</span>
          </>
        ) : (
          <>
            <Plug className="w-3.5 h-3.5" />
            <span>{t('connectSerial')}</span>
          </>
        )}
      </button>

      <div className="p-2 rounded bg-[#0B0E14] border border-slate-800 space-y-1 text-[11px] font-mono">
        <div className="flex justify-between">
          <span className="text-slate-500">{t('bufferFill')}</span>
          <span className="text-slate-200">
            {props.serialBuffered} {t('ptsUnit')}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">{t('droppedFrames')}</span>
          <span className={props.serialDropped > 0 ? 'text-amber-300' : 'text-slate-300'}>
            {props.serialDropped}
          </span>
        </div>
      </div>

      {props.serialError && (
        <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {props.serialError}
        </div>
      )}

      <p className="text-[10px] font-mono text-slate-500 leading-relaxed">{t('serialHint')}</p>
    </div>
  );
};
