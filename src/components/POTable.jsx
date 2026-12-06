import { Eye, ShieldCheck, IndianRupee, HandCoins, TimerOff, Scale, ArrowUpRight, ArrowDownLeft, Paperclip, FileText } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { dueLabel, OPEN_STATUSES, LATE_STATUSES } from '../lib/format.js';
import { collectPayment, markOverdue, requestConsultation, payFull } from '../lib/actions.js';
import { Button, Money, StatusPill, EmptyState } from './ui.jsx';

export default function POTable({ pos, emptyText = 'No purchase orders yet.' }) {
  const ctx = useApp();
  const { user, openPO, openCreate } = ctx;

  if (!pos.length) {
    return (
      <EmptyState icon={FileText} title="No purchase orders here" action={<Button onClick={openCreate}>+ Create OTP Purchase Order</Button>}>
        {emptyText}
      </EmptyState>
    );
  }

  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full min-w-[960px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-3">PO #</th>
            <th className="px-4 py-3">Counterparty</th>
            <th className="px-4 py-3">Item</th>
            <th className="px-4 py-3 text-right">Total</th>
            <th className="px-4 py-3">Split</th>
            <th className="px-4 py-3 text-right">Outstanding</th>
            <th className="px-4 py-3">Due</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Quick actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {pos.map((po) => {
            const isSeller = po.sellerId === user.id;
            const isOpen = OPEN_STATUSES.includes(po.status);
            const isLate = LATE_STATUSES.includes(po.status);
            return (
              <tr key={po.id} className="hover:bg-slate-50/80">
                <td className="px-4 py-3">
                  <button type="button" onClick={() => openPO(po.id)} className="font-bold text-navy hover:text-emerald-600">
                    {po.poNumber}
                  </button>
                  {po.billPhotoCount > 0 && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                      <Paperclip className="h-3 w-3" /> {po.billPhotoCount} photo{po.billPhotoCount > 1 ? 's' : ''}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    {isSeller ? <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-500" /> : <ArrowUpRight className="h-3.5 w-3.5 text-amber-500" />}
                    <span className="font-medium text-slate-800">{isSeller ? po.buyerName : po.sellerName}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{isSeller ? 'Receivable · you sell' : 'Payable · you buy'}</div>
                </td>
                <td className="max-w-[200px] px-4 py-3">
                  <div className="truncate text-slate-700" title={po.description}>
                    {po.description}
                  </div>
                  <div className="text-[11px] tabular-nums text-slate-400">
                    {po.quantity.toLocaleString('en-IN')} {po.unit}
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-semibold">
                  <Money value={po.totalAmount} />
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  <div className="tabular-nums">{po.advancePercent}% adv</div>
                  <div className="text-slate-400">{po.creditPeriodDays}d credit</div>
                </td>
                <td className="px-4 py-3 text-right font-semibold">
                  <Money value={po.status === 'PENDING_OTP' ? po.totalAmount : po.outstanding} className={isLate ? 'text-rose-600' : po.outstanding > 0 ? 'text-navy' : 'text-slate-400'} />
                </td>
                <td className={`px-4 py-3 text-xs ${isLate ? 'font-semibold text-rose-600' : 'text-slate-600'}`}>{isOpen || po.status === 'PENDING_OTP' ? dueLabel(po.dueInDays) : '—'}</td>
                <td className="px-4 py-3">
                  <StatusPill status={po.status} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {po.status === 'PENDING_OTP' && !isSeller && (
                      <Button size="xs" variant="amber" icon={ShieldCheck} onClick={() => openPO(po.id)}>
                        Verify OTP
                      </Button>
                    )}
                    {isOpen && !isSeller && po.outstanding > 0 && (
                      <Button size="xs" icon={IndianRupee} onClick={() => payFull(ctx, po)}>
                        Pay Now
                      </Button>
                    )}
                    {isOpen && isSeller && (
                      <Button size="xs" variant="outline" icon={HandCoins} onClick={() => collectPayment(ctx, po)}>
                        Collect Payment
                      </Button>
                    )}
                    {isLate && isSeller && (
                      <Button size="xs" variant="violet" icon={Scale} onClick={() => requestConsultation(ctx, po)}>
                        Consult
                      </Button>
                    )}
                    {isOpen && po.status !== 'DEFAULTED' && (
                      <Button size="xs" variant="ghost" icon={TimerOff} onClick={() => markOverdue(ctx, po)} title="Demo helper: push this PO past its due date">
                        {po.status === 'OVERDUE' ? 'Mark Defaulted' : 'Mark Overdue'}
                      </Button>
                    )}
                    <Button size="xs" variant="ghost" icon={Eye} onClick={() => openPO(po.id)}>
                      View
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
