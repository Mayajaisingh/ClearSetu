import { X, CheckCheck, Bell, FileText, ShieldCheck, IndianRupee, Percent, ArrowRightLeft, Landmark, Scale, AlertTriangle, Send, Clock } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { post } from '../lib/api.js';
import { timeAgo } from '../lib/format.js';
import { Button } from './ui.jsx';

const ICONS = {
  PO_RECEIVED: [FileText, 'bg-sky-100 text-sky-600'],
  PO_SENT: [Send, 'bg-slate-100 text-slate-600'],
  OTP_VERIFIED: [ShieldCheck, 'bg-emerald-100 text-emerald-600'],
  PAYMENT: [IndianRupee, 'bg-emerald-100 text-emerald-600'],
  PAYMENT_REQUEST: [IndianRupee, 'bg-amber-100 text-amber-600'],
  DISCOUNT_OFFER: [Percent, 'bg-amber-100 text-amber-600'],
  OVERLAP: [ArrowRightLeft, 'bg-amber-100 text-amber-600'],
  NBFC_PAYOUT: [Landmark, 'bg-violet-100 text-violet-600'],
  LOAN: [Landmark, 'bg-violet-100 text-violet-600'],
  CONSULTANT: [Scale, 'bg-indigo-100 text-indigo-600'],
  OVERDUE: [AlertTriangle, 'bg-rose-100 text-rose-600'],
  REMINDER: [Clock, 'bg-slate-100 text-slate-600'],
};

export default function NotificationsPanel({ open, onClose }) {
  const { data, meta, run, toast, openPO, setTab, openConsult, pay } = useApp();
  if (!open) return null;
  const list = data.notifications;
  const unread = list.filter((n) => !n.read).length;

  const markRead = (n) => !n.read && post(`/notifications/${n.id}/read`).catch(() => {});

  async function activate(n) {
    await markRead(n);
    const a = n.action;
    onClose();
    if (a?.type === 'OPEN_LOANS') setTab('loans');
    else if (a?.type === 'OPEN_OVERLAPS') setTab('overlaps');
    else if (a?.type === 'OPEN_CONSULT') openConsult(a.consultationId);
    else if (a?.poId || n.poId) openPO(a?.poId || n.poId);
    run(async () => {});
  }

  async function quickPay(n) {
    await markRead(n);
    const po = data.pos.find((p) => p.id === n.action.poId);
    if (!po || po.outstanding <= 0) {
      toast('This invoice no longer has an outstanding balance', 'info');
      return;
    }
    onClose();
    await pay({ purpose: n.action.type === 'PAY_ADVANCE' ? 'PO_ADVANCE' : 'PO_CREDIT', refId: po.id });
  }

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white shadow-2xl animate-slide-in">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-navy">
              <Bell className="h-5 w-5 text-emerald-500" /> Notifications
            </h2>
            <div className="text-xs text-slate-500">{unread} unread</div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" icon={CheckCheck} disabled={!unread} onClick={() => run(() => post('/notifications/read-all'), 'All notifications marked as read')}>
              Mark all read
            </Button>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close notifications">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {list.length === 0 && <div className="p-10 text-center text-sm text-slate-500">You're all caught up 🎉</div>}
          <ul className="divide-y divide-slate-100">
            {list.map((n) => {
              const [Icon, cls] = ICONS[n.type] || [Bell, 'bg-slate-100 text-slate-600'];
              const actPo = n.action?.poId && data.pos.find((p) => p.id === n.action.poId);
              const canPay = !!actPo && ((n.action.type === 'PAY_PO' && actPo.outstanding > 0) || (n.action.type === 'PAY_ADVANCE' && actPo.advanceDue > 0));
              return (
                <li key={n.id} className={`group flex gap-3 px-5 py-4 transition ${n.read ? 'bg-white' : 'bg-emerald-50/50'}`}>
                  <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${cls}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => activate(n)} className="block w-full text-left">
                      <div className="flex items-start justify-between gap-2">
                        <div className={`text-sm ${n.read ? 'font-medium text-slate-700' : 'font-bold text-navy'}`}>{n.title}</div>
                        {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />}
                      </div>
                      <div className="mt-0.5 text-xs leading-relaxed text-slate-500">{n.message}</div>
                    </button>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-[11px] text-slate-400">{timeAgo(n.createdAt, meta.demoNow)}</span>
                      {canPay && (
                        <Button size="xs" icon={IndianRupee} onClick={() => quickPay(n)}>
                          Pay Now
                        </Button>
                      )}
                      {!n.read && (
                        <button type="button" onClick={() => run(() => post(`/notifications/${n.id}/read`))} className="text-[11px] font-semibold text-emerald-700 hover:underline">
                          Mark as read
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>
    </div>
  );
}
