const fmt0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** ₹1,50,000 style Indian currency formatting. */
export function formatINR(n) {
  const v = round2(Number(n) || 0);
  return Number.isInteger(v) ? fmt0.format(v) : fmt2.format(v);
}

export function formatDate(iso, opts = {}) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', ...opts });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function dueLabel(days) {
  if (days === null || days === undefined) return 'Starts on OTP';
  if (days === 0) return 'Due today';
  if (days > 0) return `Due in ${days} day${days === 1 ? '' : 's'}`;
  return `${-days} day${days === -1 ? '' : 's'} overdue`;
}

export function timeAgo(iso, nowIso) {
  const now = nowIso ? new Date(nowIso).getTime() : Date.now();
  const diff = Math.max(0, now - new Date(iso).getTime());
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

/** Annualised rate implied by paying `discount` to receive `net` `days` early. */
export function annualised(discount, net, days) {
  if (!days || days <= 0 || !net) return null;
  return round2((discount / net) * (365 / days) * 100);
}

export const STATUS_LABELS = {
  PENDING_OTP: 'Pending OTP',
  ACTIVE_CREDIT: 'Active Credit',
  ADVANCE_PAID: 'Advance Paid',
  PARTIALLY_SETTLED: 'Partially Settled',
  OVERDUE: 'Overdue',
  DEFAULTED: 'Defaulted',
  SETTLED: 'Settled',
  SETTLED_VIA_NBFC: 'Settled via NBFC',
  ACTIVE: 'Active',
  REPAID: 'Repaid',
  FREE_CONSULTATION: 'Free Consultation',
  QUOTE_SENT: 'Quote Sent',
  AWAITING_PAYMENT: 'Awaiting Payment',
  PROCESS_STARTED: 'Process Started',
  CLOSED: 'Closed',
};

export const OPEN_STATUSES = ['ACTIVE_CREDIT', 'ADVANCE_PAID', 'PARTIALLY_SETTLED', 'OVERDUE', 'DEFAULTED'];
export const LATE_STATUSES = ['OVERDUE', 'DEFAULTED'];

export const LOAN_TYPE_LABELS = {
  MICRO_LOAN: '30-Day Micro Loan',
  RECOVERY_MICRO_LOAN: 'Recovery Micro-Loan',
  OVERLAP_BRIDGE: 'Overlap Bridge Loan',
};
