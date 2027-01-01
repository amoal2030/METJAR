import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Search } from 'lucide-react';

/**
 * Action-confirming micro-motion (محمد 2027-01-01, from the تصميم
 * videos): every motion answers «هل نجح؟» before a second press —
 * button → progress → drawn check, hold-to-confirm for dangerous
 * deletes, expanding search, sliding tabs, skeleton loading.
 * All respect prefers-reduced-motion via index.css.
 */

export type ActionState = 'idle' | 'busy' | 'done';

export const ActionButton: React.FC<{
  state: ActionState;
  idleLabel: React.ReactNode;
  busyLabel?: string;
  doneLabel?: string;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
  form?: string;
}> = ({ state, idleLabel, busyLabel = 'جارٍ…', doneLabel = 'تم ✓', onClick, disabled, className = '', type = 'button', form }) => (
  <button type={type} form={form} onClick={onClick} disabled={disabled || state !== 'idle'}
    aria-live="polite" className={`metjar-action-btn ${className}`}>
    {state === 'busy' ? (
      <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />{busyLabel}</span>
    ) : state === 'done' ? (
      <span className="inline-flex items-center gap-2">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden>
          <path d="M4 12.5l5 5L20 6.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round"
            strokeLinejoin="round" className="metjar-check-draw" />
        </svg>{doneLabel}
      </span>
    ) : idleLabel}
  </button>
);

/** Press-and-hold gate for dangerous deletes: a tap never deletes. */
export const HoldToConfirmButton: React.FC<{
  label: string;
  holdLabel?: string;
  busy?: boolean;
  busyLabel?: string;
  holdMs?: number;
  onConfirm: () => void;
  className?: string;
}> = ({ label, holdLabel = 'استمر بالضغط للتأكيد…', busy, busyLabel = 'جارٍ…', holdMs = 900, onConfirm, className = '' }) => {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | null>(null);
  const clear = () => { if (timer.current) window.clearTimeout(timer.current); timer.current = null; setHolding(false); };
  useEffect(() => clear, []);
  const start = () => {
    if (busy) return;
    setHolding(true);
    timer.current = window.setTimeout(() => { clear(); onConfirm(); }, holdMs);
  };
  return (
    <button type="button" disabled={busy} aria-label={`${label} — ${holdLabel}`}
      onPointerDown={start} onPointerUp={clear} onPointerLeave={clear} onPointerCancel={clear}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(); }}
      onKeyUp={clear} onBlur={clear}
      className={`metjar-hold-btn ${holding ? 'is-holding' : ''} ${className}`}
      style={{ ['--hold-ms' as string]: `${holdMs}ms` }}>
      <span className="metjar-hold-fill" aria-hidden />
      <span className="relative">{busy ? busyLabel : holding ? holdLabel : label}</span>
    </button>
  );
};

/** Search field that expands on focus (Search Expand). */
export const ExpandingSearch: React.FC<{
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}> = ({ value, onChange, placeholder, label, className = '' }) => (
  <label className={`metjar-search-expand ${className}`}>
    <Search className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
      aria-label={label} type="search" />
  </label>
);

/** Tabs whose active pill glides between options (Tab Pill Glide). */
export const SlidingTabs: React.FC<{
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}> = ({ options, value, onChange, label }) => {
  const idx = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div role="tablist" aria-label={label} className="metjar-sliding-tabs"
      style={{ ['--tab-count' as string]: options.length, ['--tab-idx' as string]: idx }}>
      <span className="metjar-sliding-pill" aria-hidden />
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={o.id === value}
          onClick={() => onChange(o.id)} className={o.id === value ? 'is-active' : ''}>
          {o.label}
        </button>
      ))}
    </div>
  );
};

/** Skeleton placeholder instead of a blank gap while loading. */
export const Skeleton: React.FC<{ lines?: number; className?: string }> = ({ lines = 3, className = '' }) => (
  <div className={`space-y-2 ${className}`} aria-busy="true" aria-label="جارٍ التحميل">
    {Array.from({ length: lines }).map((_, i) => (
      <div key={i} className="metjar-skeleton" style={{ width: `${100 - i * 18}%` }} />
    ))}
  </div>
);

export const DoneCheck: React.FC<{ className?: string }> = ({ className = 'h-6 w-6' }) => (
  <Check className={`${className} metjar-pop`} aria-hidden />
);
