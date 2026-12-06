import { useState } from 'react';
import { Landmark, IndianRupee, CheckCircle2, AlertTriangle, Wallet } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { formatDate, dueLabel, LOAN_TYPE_LABELS } from '../lib/format.js';
import { Button, Money, StatusPill, EmptyState, Badge } from './ui.jsx';

export default function LoansTab() {
  const { data, user, pay, openPO } = useApp();
  const [busy, setBusy] = useState(null);
  const mine = data.loans.filter((l) => l.borrowerId === user.id);
  const asPayee = data.loans.filter((l) => l.payeeId === user.id);
  const active = mine.filter((l) => l.status !== 'REPAID');
  const totalActive = active.reduce((s, l) => s + l.principal, 0);
  const totalFees = mine.reduce((s, l) => s + l.fee, 0);

  async function repay(loan) {
    setBusy(loan.id);
    await pay({ purpose: 'LOAN_REPAY', refId: loan.id });
    setBusy(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-navy">Outstanding Loans</h1>
        <p className="text-sm text-slate-500">NBFC micro-loans, recovery micro-loans and overlap bridge loans taken by {user.businessName}.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Landmark className="h-4 w-4 text-violet-500" /> Active outstanding
          </div>
          <Money value={totalActive} className="mt-2 block text-2xl font-extrabold text-navy" />
          <div className="text-xs text-slate-500">{active.length} active loan(s)</div>
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Wallet className="h-4 w-4 text-amber-500" /> Discount fees to NBFCs
          </div>
          <Money value={totalFees} className="mt-2 block text-2xl font-extrabold text-navy" />
          <div className="text-xs text-slate-500">Lifetime, across {mine.length} loan(s)</div>
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Repaid
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums text-navy">{mine.length - active.length}</div>
          <div className="text-xs text-slate-500">On-time repayment boosts your trust score</div>
        </div>
      </div>

      <div className="card">
        {mine.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={Landmark} title="No loans yet">
              Take a 30-day NBFC micro-loan from any invoice's discount calculator, or bridge a cashflow overlap.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Loan</th>
                  <th className="px-4 py-3">Lender NBFC</th>
                  <th className="px-4 py-3">Related PO #</th>
                  <th className="px-4 py-3 text-right">Principal</th>
                  <th className="px-4 py-3 text-right">Discount / Interest Fee</th>
                  <th className="px-4 py-3 text-right">Paid to Seller</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mine.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-bold text-navy">{l.loanNumber}</div>
                      <Badge color={l.type === 'RECOVERY_MICRO_LOAN' ? 'rose' : l.type === 'OVERLAP_BRIDGE' ? 'amber' : 'violet'}>{LOAN_TYPE_LABELS[l.type]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{l.lenderName}</td>
                    <td className="px-4 py-3">
                      <button type="button" className="font-semibold text-emerald-700 hover:underline" onClick={() => openPO(l.poId)}>
                        {l.poNumber}
                      </button>
                      <div className="text-[11px] text-slate-400">
                        to {l.payeeName}
                        {l.linkedReceivablePoNumber && ` · repays from ${l.linkedReceivablePoNumber}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      <Money value={l.principal} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Money value={l.fee} /> <span className="text-[11px] text-slate-400">({l.discountPercent}%)</span>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">
                      <Money value={l.disbursedAmount} />
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-700">{formatDate(l.dueDate)}</div>
                      {l.status !== 'REPAID' && <div className={l.dueInDays < 0 ? 'font-semibold text-rose-600' : 'text-slate-400'}>{dueLabel(l.dueInDays)}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill status={l.status} />
                      {l.repaidVia === 'AUTO_SWEEP' && <div className="mt-0.5 text-[10px] text-slate-400">auto-swept</div>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {l.status !== 'REPAID' ? (
                        <Button size="sm" icon={IndianRupee} loading={busy === l.id} onClick={() => repay(l)}>
                          Repay Loan via Razorpay
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">Repaid {formatDate(l.repaidAt)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {asPayee.length > 0 && (
        <div className="card p-5">
          <h2 className="mb-1 font-bold text-navy">NBFC payouts you received</h2>
          <p className="mb-3 text-xs text-slate-500">Invoices where an NBFC paid you on the buyer's behalf — no repayment needed from you.</p>
          <div className="space-y-2">
            {asPayee.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-4 py-2.5 text-sm">
                {l.type === 'RECOVERY_MICRO_LOAN' ? <AlertTriangle className="h-4 w-4 text-rose-500" /> : <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                <span>
                  <b className="text-navy">{l.lenderName}</b> paid you <Money value={l.disbursedAmount} className="font-semibold" /> for {l.poNumber} on behalf of {l.borrowerName}
                </span>
                <span className="ml-auto text-xs text-slate-400">{formatDate(l.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
