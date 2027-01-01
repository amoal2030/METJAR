import React from 'react';
import { LucideIcon } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { Skeleton } from './Motion';

interface BrandStateProps {
  title: string;
  description?: string;
  detail?: string;
  icon?: LucideIcon;
  loading?: boolean;
  tone?: 'status' | 'alert';
  children?: React.ReactNode;
}

/**
 * Full-screen loading / recovery / unavailable state.
 *
 * Refreshing موقعي الإلكتروني must immediately read as the black, white, and gold
 * identity — never as a bare light page with a lone error line (which
 * looks like the retired design). Every such state therefore carries the
 * black brand band, the موقعي الإلكتروني wordmark, and a white card with a gold rule.
 */
export const BrandState: React.FC<BrandStateProps> = ({
  title,
  description,
  detail,
  icon: Icon,
  loading = false,
  tone = 'status',
  children,
}) => {
  return (
    <div className="min-h-screen bg-[#FAF7F0] dark:bg-stone-950 flex flex-col">
      <header className="bg-[#171512] px-6 py-4">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3">
          <BrandMark size={36} />
          <div className="leading-tight">
            <p className="text-base font-bold text-white">موقعي الإلكتروني</p>
            <p className="text-[11px] font-semibold text-[#C9A227]">
              منصة متجرك الإلكتروني
            </p>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-6">
        <section
          role={tone}
          aria-live="polite"
          aria-busy={loading || undefined}
          className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E8E0CF] dark:border-stone-800 bg-white dark:bg-stone-900 text-center shadow-sm"
        >
          <div className="h-1.5 bg-[#C9A227]" aria-hidden="true" />
          <div className="p-6 sm:p-8">
            {loading ? (
              <div
                className="mx-auto mb-5 h-11 w-11 animate-spin rounded-full border-4 border-[#E8E0CF] border-t-[#C9A227] dark:border-stone-700 dark:border-t-[#C9A227]"
                aria-hidden="true"
              />
            ) : Icon ? (
              <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-[#171512] text-[#C9A227]">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </div>
            ) : null}
            <h1 className="mb-2 text-lg font-bold text-[#171512] dark:text-stone-100">
              {title}
            </h1>
            {description && (
              <p className="text-sm leading-relaxed text-[#6B6252] dark:text-stone-400">
                {description}
              </p>
            )}
            {detail && (
              <p className="mt-3 text-xs font-mono-num text-stone-400" dir="ltr">
                {detail}
              </p>
            )}
            {loading && <Skeleton lines={3} className="mx-auto mt-6 max-w-xs text-start" />}
            {children && <div className="mt-6 flex flex-col gap-2">{children}</div>}
          </div>
        </section>
      </main>
    </div>
  );
};
