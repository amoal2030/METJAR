import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: LucideIcon;
  tone?: 'navy' | 'blue' | 'turquoise' | 'amber';
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'blue',
}) => {
  const toneClasses = {
    navy: 'text-[#10243A] dark:text-slate-100 bg-[#10243A]/8 dark:bg-slate-800',
    blue: 'text-[#1764FF] bg-[#1764FF]/10',
    turquoise: 'text-[#08C99B] bg-[#08C99B]/12',
    amber: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
  }[tone];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{label}</p>
        <p className="mt-2 text-2xl font-bold text-[#10243A] dark:text-white tabular-nums tracking-tight">
          {value}
        </p>
        {sublabel && (
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">{sublabel}</p>
        )}
      </div>
      {Icon && (
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${toneClasses}`}>
          <Icon className="w-5 h-5" />
        </div>
      )}
    </div>
  );
};
