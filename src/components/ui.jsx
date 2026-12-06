import { useEffect } from 'react';
import { X, Loader2, Info } from 'lucide-react';
import { formatINR, STATUS_LABELS } from '../lib/format.js';

const BTN_VARIANTS = {
  primary: 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-sm shadow-emerald-500/20',
  navy: 'bg-navy text-white hover:bg-navy-800',
  amber: 'bg-amber-500 text-white hover:bg-amber-600 shadow-sm shadow-amber-500/20',
  outline: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  violet: 'bg-violet-600 text-white hover:bg-violet-700',
};
const BTN_SIZES = {
  xs: 'px-2 py-1 text-xs gap-1',
  sm: 'px-3 py-1.5 text-xs gap-1.5',
  md: 'px-4 py-2 text-sm gap-2',
  lg: 'px-5 py-2.5 text-sm gap-2',
};

export function Button({ variant = 'primary', size = 'md', loading = false, icon: Icon, className = '', children, disabled, ...rest }) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-lg font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:cursor-not-allowed disabled:opacity-50 ${BTN_VARIANTS[variant]} ${BTN_SIZES[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
      {children}
    </button>
  );
}

export function Money({ value, className = '' }) {
  return <span className={`tabular-nums ${className}`}>{formatINR(value)}</span>;
}

const STATUS_STYLES = {
  PENDING_OTP: 'bg-amber-50 text-amber-700 ring-amber-200',
  ACTIVE_CREDIT: 'bg-sky-50 text-sky-700 ring-sky-200',
  ADVANCE_PAID: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  PARTIALLY_SETTLED: 'bg-teal-50 text-teal-700 ring-teal-200',
  OVERDUE: 'bg-orange-50 text-orange-700 ring-orange-200',
  DEFAULTED: 'bg-rose-50 text-rose-700 ring-rose-200',
  SETTLED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  SETTLED_VIA_NBFC: 'bg-violet-50 text-violet-700 ring-violet-200',
  ACTIVE: 'bg-sky-50 text-sky-700 ring-sky-200',
  REPAID: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  FREE_CONSULTATION: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  QUOTE_SENT: 'bg-amber-50 text-amber-700 ring-amber-200',
  AWAITING_PAYMENT: 'bg-amber-50 text-amber-700 ring-amber-200',
  PROCESS_STARTED: 'bg-violet-50 text-violet-700 ring-violet-200',
  CLOSED: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export function StatusPill({ status, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_STYLES[status] || 'bg-slate-100 text-slate-600 ring-slate-200'} ${className}`}
      title={status}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function Badge({ children, color = 'slate', className = '' }) {
  const colors = {
    slate: 'bg-slate-100 text-slate-700',
    emerald: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-800',
    rose: 'bg-rose-100 text-rose-800',
    violet: 'bg-violet-100 text-violet-800',
    sky: 'bg-sky-100 text-sky-800',
    navy: 'bg-navy text-white',
  };
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${colors[color]} ${className}`}>{children}</span>;
}

export function Modal({ open = true, onClose, title, subtitle, children, width = 'max-w-3xl', footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-navy/60 p-3 backdrop-blur-sm animate-fade-in sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`card my-4 w-full ${width} animate-pop-in overflow-hidden`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-navy">{title}</h2>
            {subtitle && <div className="mt-0.5 text-sm text-slate-500">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="max-h-[calc(100vh-12rem)] overflow-y-auto px-5 py-5 scrollbar-thin">{children}</div>
        {footer && <div className="border-t border-slate-200 bg-slate-50 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-400">
        <Icon className="h-6 w-6" />
      </div>
      <div className="font-semibold text-navy">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Tooltip({ text, children, className = '' }) {
  return (
    <span className={`group relative inline-flex ${className}`} tabIndex={0}>
      {children}
      <span className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-72 -translate-x-1/2 rounded-lg bg-navy px-3 py-2 text-left text-xs font-normal leading-relaxed text-slate-100 shadow-xl group-hover:block group-focus:block">
        {text}
      </span>
    </span>
  );
}

export function Row({ label, children, strong = false, className = '' }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-1.5 text-sm ${className}`}>
      <span className="text-slate-500">{label}</span>
      <span className={`text-right ${strong ? 'font-bold text-navy' : 'font-medium text-slate-800'}`}>{children}</span>
    </div>
  );
}

export function SectionTitle({ icon: Icon, children, right }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-600">
        {Icon && <Icon className="h-4 w-4 text-emerald-600" />}
        {children}
      </h3>
      {right}
    </div>
  );
}
