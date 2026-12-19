import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: LucideIcon;
  tone?: 'ink' | 'gold' | 'charcoal' | 'amber';
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'gold',
}) => {
  const toneClasses = {
    ink: 'text-[#171512] dark:text-stone-100 bg-[#171512]/8 dark:bg-stone-800',
    gold: 'text-[#8A6508] dark:text-[#C9A227] bg-[#C9A227]/10',
    charcoal: 'text-[#C9A227] bg-[#171512] dark:bg-stone-800',
    amber: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
  }[tone];

  return (
    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-stone-500 dark:text-stone-400 truncate">{label}</p>
        <p className="mt-2 text-2xl font-bold text-[#171512] dark:text-white tabular-nums tracking-tight">
          {value}
        </p>
        {sublabel && (
          <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400 truncate">{sublabel}</p>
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
