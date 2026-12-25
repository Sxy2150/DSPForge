import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { generateFilterCode } from '../dsp/codegen';
import { designActiveFilter } from '../dsp/pipeline';
import { useI18n } from '../i18n/I18nContext';
import type { CodegenLanguage, FilterConfig } from '../types/signal';

interface CodeExportDrawerProps {
  open: boolean;
  onClose: () => void;
  filterConfig: FilterConfig;
  sampleRate: number;
}

export const CodeExportDrawer: React.FC<CodeExportDrawerProps> = ({
  open,
  onClose,
  filterConfig,
  sampleRate,
}) => {
  const { t } = useI18n();
  const [language, setLanguage] = useState<CodegenLanguage>('cmsis');
  const [copied, setCopied] = useState(false);

  const isSpice = filterConfig.family === 'spice';
  const effectiveLang: CodegenLanguage =
    isSpice && language !== 'python' ? 'c' : language;

  const generated = useMemo(() => {
    const design = designActiveFilter(filterConfig, sampleRate);
    return generateFilterCode(design, effectiveLang);
  }, [filterConfig, sampleRate, effectiveLang]);

  if (!open) return null;

  const tabs: Array<{ id: CodegenLanguage; label: string }> = isSpice
    ? [
        { id: 'c', label: 'SPICE Netlist (.cir)' },
        { id: 'python', label: 'Python / PySpice (.py)' },
      ]
    : [
        { id: 'cmsis', label: t('tabCmsis') },
        { id: 'c', label: t('tabPureC') },
        { id: 'python', label: t('tabPython') },
        { id: 'matlab', label: t('tabMatlab') },
      ];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generated.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = generated.code;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([generated.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = generated.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl bg-[#101520] border-l border-slate-800 flex flex-col h-full shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">{t('exportTitle')}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{t('exportSub')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-[#0B0E14] p-0.5 rounded-lg border border-slate-800">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLanguage(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  effectiveLang === tab.id
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t('copied') : t('copyCode')}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{generated.filename}</span>
            </button>
          </div>
        </div>

        {!filterConfig.enabled && (
          <div className="mx-5 mt-3 px-3 py-2 rounded bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            {t('filterBypassedNote')}
          </div>
        )}

        {/* Code Preview */}
        <div className="flex-1 overflow-auto p-5">
          <pre className="p-4 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs font-mono text-slate-200 leading-relaxed overflow-x-auto">
            <code>{generated.code}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
