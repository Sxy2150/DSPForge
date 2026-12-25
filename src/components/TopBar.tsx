import React from 'react';
import {
  Activity,
  Code2,
  FileAudio,
  Globe,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Usb,
  Waves,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import type { SignalSourceKind } from '../types/signal';

interface TopBarProps {
  sourceKind: SignalSourceKind;
  onSourceChange: (kind: SignalSourceKind) => void;
  running: boolean;
  onToggleRun: () => void;
  sampleRate: number;
  cursorsEnabled: boolean;
  onToggleCursors: () => void;
  onResetZoom: () => void;
  onOpenExport: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  sourceKind,
  onSourceChange,
  running,
  onToggleRun,
  sampleRate,
  cursorsEnabled,
  onToggleCursors,
  onResetZoom,
  onOpenExport,
  sidebarOpen,
  onToggleSidebar,
}) => {
  const { locale, toggleLocale, t } = useI18n();

  const sources: Array<{ id: SignalSourceKind; label: string; icon: React.ReactNode }> = [
    { id: 'generator', label: t('sourceGenerator'), icon: <Waves className="w-3.5 h-3.5" /> },
    { id: 'file', label: t('sourceFile'), icon: <FileAudio className="w-3.5 h-3.5" /> },
    { id: 'serial', label: t('sourceSerial'), icon: <Usb className="w-3.5 h-3.5" /> },
  ];

  const fsLabel =
    sampleRate >= 1000
      ? `${(sampleRate / 1000).toFixed(sampleRate % 1000 === 0 ? 0 : 2)} kHz`
      : `${sampleRate.toFixed(0)} Hz`;

  return (
    <header className="h-12 shrink-0 bg-[#101520] border-b border-slate-800/90 px-3 flex items-center justify-between gap-2 select-none">
      {/* Left: Sidebar toggle + Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          title="Toggle Inspector"
          className={`p-1.5 rounded-md border transition-colors ${
            sidebarOpen
              ? 'bg-slate-800/90 border-slate-700 text-cyan-300'
              : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-cyan-400/20 to-amber-500/20 border border-cyan-400/40 flex items-center justify-center">
            <Activity className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold tracking-tight text-sm text-slate-100">DSPForge</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/25">
                v0.1
              </span>
            </div>
            <p className="hidden xl:block text-[10px] text-slate-500">{t('brandSub')}</p>
          </div>
        </div>
      </div>

      {/* Center: Source tabs */}
      <div className="flex items-center bg-[#0B0E14] p-0.5 rounded-lg border border-slate-800">
        {sources.map((src) => {
          const active = sourceKind === src.id;
          return (
            <button
              key={src.id}
              type="button"
              onClick={() => onSourceChange(src.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                active
                  ? 'bg-slate-800 text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {src.icon}
              <span>{src.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Controls */}
      <div className="flex items-center gap-1.5">
        <div className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded bg-[#0B0E14] border border-slate-800 text-[11px] font-mono text-slate-300">
          <span className="text-slate-500">fs</span>
          <span className="text-cyan-300">{fsLabel}</span>
        </div>

        {sourceKind !== 'file' && (
          <button
            type="button"
            onClick={onToggleRun}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
              running
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
            }`}
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{running ? t('hold') : t('run')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleCursors}
          title={t('cursors')}
          aria-label={t('cursors')}
          className={`hidden sm:flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border transition-colors ${
            cursorsEnabled
              ? 'bg-violet-500/20 border-violet-400/50 text-violet-200'
              : 'bg-[#0B0E14] border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Ruler className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t('cursors')}</span>
        </button>

        <button
          type="button"
          onClick={onResetZoom}
          title={t('resetZoom')}
          className="p-1.5 rounded-md bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors shadow-sm shadow-cyan-500/20"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{t('exportCode')}</span>
        </button>

        <button
          type="button"
          onClick={toggleLocale}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-mono bg-[#0B0E14] border border-slate-800 text-slate-300 hover:border-slate-600 transition-colors"
        >
          <Globe className="w-3.5 h-3.5 text-slate-400" />
          <span>{locale === 'en' ? '中文' : 'EN'}</span>
        </button>
      </div>
    </header>
  );
};
