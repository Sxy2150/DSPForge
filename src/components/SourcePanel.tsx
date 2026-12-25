import React, { useRef, useState } from 'react';
import { AlertTriangle, Plug, PlugZap, Upload } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { GENERATOR_PRESETS, type GeneratorConfig } from '../sources/generator';
import type { ParsedFileSignal } from '../sources/fileParser';
import { isWebSerialSupported } from '../sources/serial';
import type { SerialProtocol, SignalSourceKind } from '../types/signal';

interface SourcePanelProps {
  sourceKind: SignalSourceKind;
  generatorConfig: GeneratorConfig;
  onGeneratorChange: (cfg: GeneratorConfig) => void;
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

  if (props.sourceKind === 'generator') {
    const cfg = props.generatorConfig;
    const nyquist = Math.floor(cfg.sampleRate * 0.48);

    const update = (patch: Partial<GeneratorConfig>) =>
      props.onGeneratorChange({ ...cfg, ...patch });

    return (
      <div className="space-y-3">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('preset')}</label>
          <div className="grid grid-cols-1 gap-1">
            {GENERATOR_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => props.onGeneratorChange({ ...p.config })}
                className="text-left px-2.5 py-1.5 rounded bg-[#0B0E14] hover:bg-slate-800/90 border border-slate-800 hover:border-cyan-500/40 text-xs text-slate-200 transition-colors"
              >
                {locale === 'en' ? p.labelEn : p.labelZh}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">{t('sampleRate')}</label>
            <select
              value={cfg.sampleRate}
              onChange={(e) => update({ sampleRate: Number(e.target.value) })}
              className="w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 text-xs font-mono text-slate-200"
            >
              {[1000, 2000, 5000, 10000, 20000, 48000].map((fs) => (
                <option key={fs} value={fs}>
                  {fs >= 1000 ? `${fs / 1000} kHz` : `${fs} Hz`}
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

        <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
          <span>{t('chirpMode')}</span>
          <input
            type="checkbox"
            checked={cfg.chirpEnabled}
            onChange={(e) => update({ chirpEnabled: e.target.checked })}
            className="accent-cyan-400 rounded"
          />
        </label>

        {cfg.chirpEnabled ? (
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[11px] font-mono">
                <span className="text-slate-400">{t('chirpStart')}</span>
                <span className="text-cyan-300">{cfg.chirpStartHz} Hz</span>
              </div>
              <input
                type="range"
                min={10}
                max={Math.max(50, nyquist - 50)}
                value={Math.min(cfg.chirpStartHz, nyquist)}
                onChange={(e) => update({ chirpStartHz: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] font-mono">
                <span className="text-slate-400">{t('chirpEnd')}</span>
                <span className="text-cyan-300">{cfg.chirpEndHz} Hz</span>
              </div>
              <input
                type="range"
                min={50}
                max={nyquist}
                value={Math.min(cfg.chirpEndHz, nyquist)}
                onChange={(e) => update({ chirpEndHz: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-[11px] font-mono">
                <span className="text-slate-400">{t('tone1')}</span>
                <span className="text-cyan-300">
                  {cfg.tone1FreqHz} Hz · {cfg.tone1Amp.toFixed(2)}V
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={nyquist}
                value={Math.min(cfg.tone1FreqHz, nyquist)}
                onChange={(e) => update({ tone1FreqHz: Number(e.target.value) })}
                className="w-full h-1.5"
              />
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={cfg.tone1Amp}
                onChange={(e) => update({ tone1Amp: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-mono">
                <span className="text-slate-400">{t('tone2')}</span>
                <span className="text-cyan-300">
                  {cfg.tone2FreqHz} Hz · {cfg.tone2Amp.toFixed(2)}V
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={nyquist}
                value={Math.min(cfg.tone2FreqHz, nyquist)}
                onChange={(e) => update({ tone2FreqHz: Number(e.target.value) })}
                className="w-full h-1.5"
              />
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={cfg.tone2Amp}
                onChange={(e) => update({ tone2Amp: Number(e.target.value) })}
                className="w-full h-1.5"
              />
            </div>
          </div>
        )}

        <div>
          <div className="flex justify-between text-[11px] font-mono">
            <span className="text-slate-400">{t('noise')}</span>
            <span className="text-slate-200">{cfg.noiseAmp.toFixed(2)} V</span>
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

        <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
          <span>{t('hum50')}</span>
          <input
            type="checkbox"
            checked={cfg.hum50Hz}
            onChange={(e) => update({ hum50Hz: e.target.checked })}
            className="accent-cyan-400 rounded"
          />
        </label>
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
                max={1000000}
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
            <option value="firewater">FireWater (CSV)</option>
            <option value="justfloat">JustFloat (Bin)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t('assumedFs')}</label>
          <input
            type="number"
            min={10}
            max={500000}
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
          <span className="text-slate-200">{props.serialBuffered} pts</span>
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
