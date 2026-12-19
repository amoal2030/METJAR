import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-white/70 dark:bg-stone-900/60 px-6 py-12 text-center">
      <div className="mx-auto w-12 h-12 rounded-xl bg-[#FAF7F0] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center text-[#8A6508] dark:text-[#C9A227] mb-4">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="text-base font-semibold text-[#171512] dark:text-white">{title}</h3>
      <p className="mt-1.5 text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-sm font-medium transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
