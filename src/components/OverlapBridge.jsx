import { useState } from 'react';
import { ArrowRightLeft, ArrowUpRight, ArrowDownLeft, Landmark, Link2, CheckCircle2, Info, Lock } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { post } from '../lib/api.js';
import { round2, formatINR, formatDate, annualised } from '../lib/format.js';
import { Button, Money, EmptyState, StatusPill, Badge } from './ui.jsx';
import DiscountAgreement, { isDiscountLocked } from './DiscountAgreement.jsx';

function OverlapCard({ o }) {
  const { user, meta, run } = useApp();
  const offer = o.payable.discountOffer;
  const locked = isDiscountLocked(offer);
  const agreed = offer?.status === 'ACCEPTED' ? offer.percent : null;
  const [draftPct, setPct] = useState(0.75);
  const pct = locked ? offer.percent : draftPct;
  const [lenderId, setLenderId] = useState('kaveri');
  const [busy, setBusy] = useState(false);
  const amount = o.payable.amount;
  const fee = round2((amount * pct) / 100);
  const payout = round2(amount - fee);
  const lender = meta.lenders.find((l) => l.id === lenderId);
  const X = o.payable.dueInDays;
  const Y = o.receivable.dueInDays;
  const scale = (d) => `${Math.min(100, (d / Math.max(Y, 1)) * 100)}%`;
  const yieldPa = annualised(fee, payout, Y);

  async function finance() {
    setBusy(true);
    await run(
      () => post('/overlaps/finance', { payablePoId: o.payable.poId, receivablePoId: o.receivable.poId, discountPercent: agreed, lenderId }),
      (r) => `${lender.name} paid ${o.payable.counterpartyName} ${formatINR(r.loan.disbursedAmount)} now · loan ${r.loan.loanNumber} due in ${Y} days`
    );
    setBusy(false);
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-gradient-to-r from-amber-50 to-white px-5 py-3">
        <div className="flex items-center gap-2 font-bold text-navy">
          <ArrowRightLeft className="h-5 w-5 text-amber-500" /> Cashflow Overlap Bridge
        </div>
        <span className="rounded-full bg-amber-500 px-3 py-1 text-sm font-extrabold tabular-nums text-navy">Overlap Window: {o.overlapDays} Days</span>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-rose-600">
                <ArrowUpRight className="h-4 w-4" /> Outgoing obligation
              </div>
              <div className="mt-1 text-sm text-slate-600">
                <b className="text-navy">{user.businessName}</b> (A) → <b className="text-navy">{o.payable.counterpartyName}</b> (B)
              </div>
              <Money value={o.payable.amount} className="mt-2 block text-2xl font-extrabold text-navy" />
              <div className="text-xs text-slate-500">
                {o.payable.poNumber} · due in <b className="tabular-nums">{X} days</b> ({formatDate(o.payable.dueDate)})
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-600">
                <ArrowDownLeft className="h-4 w-4" /> Incoming receivable
              </div>
              <div className="mt-1 text-sm text-slate-600">
                <b className="text-navy">{o.receivable.counterpartyName}</b> (C) → <b className="text-navy">{user.businessName}</b> (A)
              </div>
              <Money value={o.receivable.amount} className="mt-2 block text-2xl font-extrabold text-navy" />
              <div className="text-xs text-slate-500">
                {o.receivable.poNumber} · due in <b className="tabular-nums">{Y} days</b> ({formatDate(o.receivable.dueDate)})
              </div>
            </div>
          </div>

          {/* Timeline visual */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-6 text-xs font-semibold uppercase tracking-wide text-slate-500">Timing gap</div>
            <div className="relative mx-2 h-2 rounded-full bg-slate-200">
              <div className="absolute inset-y-0 rounded-full bg-amber-400/80" style={{ left: scale(X), width: `calc(${scale(Y)} - ${scale(X)})` }} />
              {[
                { d: 0, label: 'Today', cls: 'bg-navy' },
                { d: X, label: `Day ${X}: pay B`, cls: 'bg-rose-500' },
                { d: Y, label: `Day ${Y}: C pays A`, cls: 'bg-emerald-500' },
              ].map((m) => (
                <div key={m.label} className="absolute -top-1.5 -translate-x-1/2" style={{ left: scale(m.d) }}>
                  <div className={`h-5 w-5 rounded-full ring-4 ring-white ${m.cls}`} />
                  <div className={`mt-1 whitespace-nowrap text-[11px] font-semibold text-slate-600 ${m.d === Y ? '-translate-x-1/2' : m.d === 0 ? '' : '-translate-x-1/4'}`}>{m.label}</div>
                </div>
              ))}
            </div>
            <div className="mt-10 flex items-start gap-2 text-xs text-slate-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              For {o.overlapDays} days you'd be short of cash: B must be paid before C pays you. A partner NBFC pays B on your behalf now and is repaid automatically from C's payment.
              {!o.fullyCovered && <span className="font-semibold text-amber-700"> Note: receivable covers only {Math.round(o.coverageRatio * 100)}% of the payable.</span>}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-navy">Discount Request {locked && <span className="text-[11px] font-normal text-slate-400">({offer.status === 'ACCEPTED' ? 'agreed' : 'awaiting approval'})</span>}</span>
            <span className="rounded-md bg-navy px-2 py-0.5 font-bold tabular-nums text-white">{pct.toFixed(2)}%</span>
          </div>
          <input type="range" min="0.5" max="1" step="0.05" value={Math.min(1, pct)} disabled={locked} onChange={(e) => setPct(Number(e.target.value))} className="mt-2 w-full disabled:opacity-50" aria-label="Overlap discount percent" />
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>0.5%</span>
            <span>0.75% default</span>
            <span>1.0%</span>
          </div>

          <label className="label mt-4" htmlFor={`lender-${o.id}`}>Partner NBFC</label>
          <select id={`lender-${o.id}`} className="input" value={lenderId} onChange={(e) => setLenderId(e.target.value)}>
            {meta.lenders.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <div className="mt-1 text-[11px] text-slate-500">{lender?.tagline}</div>

          <div className="mt-4 divide-y divide-slate-200 rounded-xl bg-white">
            <div className="flex justify-between px-3 py-2 text-sm">
              <span className="text-slate-500">Payable to B</span>
              <Money value={amount} className="font-semibold" />
            </div>
            <div className="flex justify-between px-3 py-2 text-sm">
              <span className="text-slate-500">Bridge fee ({pct}%)</span>
              <Money value={fee} className="font-semibold text-rose-600" />
            </div>
            <div className="flex justify-between px-3 py-2.5">
              <span className="font-semibold text-navy">NBFC payout to {o.payable.counterpartyName} today</span>
              <Money value={payout} className="text-lg font-extrabold text-emerald-600" />
            </div>
            <div className="flex justify-between px-3 py-2 text-sm">
              <span className="text-slate-500">You repay NBFC in {Y} days</span>
              <Money value={amount} className="font-semibold" />
            </div>
          </div>
          <div className="mt-2 text-[11px] text-slate-500">Lender yield ≈ {yieldPa}% p.a. · B gets paid {X} days early, you keep your cash buffer.</div>
          <div className="mt-4">
            <DiscountAgreement
              poId={o.payable.poId}
              poNumber={o.payable.poNumber}
              offer={offer}
              otherName={o.payable.counterpartyName}
              pct={pct}
              net={payout}
              isSeller={false}
              context="OVERLAP_BRIDGE"
            />
          </div>
          {agreed == null && (
            <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Lock className="h-3.5 w-3.5" /> {o.payable.counterpartyName} (B) must approve the discount before the NBFC can pay.
            </div>
          )}
          <Button className="mt-3 w-full" size="lg" icon={Link2} disabled={agreed == null} loading={busy} onClick={finance}>
            Connect NBFC & Pay B
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function OverlapBridge() {
  const { data, user, openPO } = useApp();
  const bridgeLoans = data.loans.filter((l) => l.type === 'OVERLAP_BRIDGE' && l.borrowerId === user.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-navy">Cashflow Overlap Bridge</h1>
        <p className="max-w-3xl text-sm text-slate-500">
          ClearSetu scans your payables and receivables: if <b>you (A)</b> must pay <b>B</b> in X days but <b>C</b> pays you in Y days (Y &gt; X), there's a Y − X day cash gap. Request a 0.5–1% discount; once B approves it, a partner NBFC pays B immediately.
        </p>
      </div>

      {data.overlaps.length === 0 ? (
        <EmptyState icon={ArrowRightLeft} title="No cashflow overlaps detected">
          You have no active payable that falls due before a matching receivable. Overlaps appear automatically when, e.g., you owe a supplier in 10 days and a customer pays you in 15 days.
        </EmptyState>
      ) : (
        data.overlaps.map((o) => <OverlapCard key={o.id} o={o} />)
      )}

      {bridgeLoans.length > 0 && (
        <div className="card p-5">
          <h2 className="mb-3 flex items-center gap-2 font-bold text-navy">
            <Landmark className="h-5 w-5 text-violet-500" /> Your overlap bridge loans
          </h2>
          <div className="space-y-2">
            {bridgeLoans.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <b className="text-navy">{l.loanNumber}</b>
                <span className="text-slate-500">
                  {l.lenderName} paid {l.payeeName} <Money value={l.disbursedAmount} className="font-semibold text-navy" /> for{' '}
                  <button type="button" className="font-semibold text-emerald-700 hover:underline" onClick={() => openPO(l.poId)}>
                    {l.poNumber}
                  </button>
                </span>
                <Badge color="amber">auto-repays from {l.linkedReceivablePoNumber}</Badge>
                <span className="ml-auto">
                  <StatusPill status={l.status} />
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
