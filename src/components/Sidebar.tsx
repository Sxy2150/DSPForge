import React from 'react';
import { BarChart3, Filter, Radio } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

interface SidebarProps {
  open: boolean;
  sourceContent: React.ReactNode;
  fftContent: React.ReactNode;
  filterContent: React.ReactNode;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  sourceContent,
  fftContent,
  filterContent,
}) => {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <aside className="w-[312px] shrink-0 bg-[#0E131D] border-r border-slate-800/90 overflow-y-auto p-3 space-y-3">
      <section className="rounded-lg bg-[#131A27] border border-slate-800/90 p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-2.5">
          <Radio className="w-3.5 h-3.5 text-cyan-400" />
          <span>{t('secSource')}</span>
        </div>
        {sourceContent}
      </section>

      <section className="rounded-lg bg-[#131A27] border border-slate-800/90 p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-2.5">
          <Filter className="w-3.5 h-3.5 text-amber-400" />
          <span>{t('secFilter')}</span>
        </div>
        {filterContent}
      </section>

      <section className="rounded-lg bg-[#131A27] border border-slate-800/90 p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-2.5">
          <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
          <span>{t('secFft')}</span>
        </div>
        {fftContent}
      </section>
    </aside>
  );
};
