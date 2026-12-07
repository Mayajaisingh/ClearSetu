import { useState } from 'react';
import { Percent, Zap, Landmark, Info, ShieldAlert, CheckCircle2, Lock } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { post } from '../lib/api.js';
import { round2, annualised, formatINR, formatDate } from '../lib/format.js';
import { Button, Money, Tooltip, Badge } from './ui.jsx';
import DiscountAgreement, { isDiscountLocked } from './DiscountAgreement.jsx';

const RECOVERY_TOOLTIP =
  'Recovery Micro-Loan (Late-Settlement Option): instead of a months-long legal battle, the seller accepts a slightly larger discount and gets cash today. The NBFC prices the higher risk of a late payer through that discount, and the buyer gets 30 more days to repay — everyone avoids litigation.';

export default function DiscountCalculator({ po }) {
  const { user, meta, run, pay } = useApp();
  const isBuyer = po.buyerId === user.id;
  const isLate = po.isLate;
  const offer = po.discountOffer;
  const locked = isDiscountLocked(offer);
  const agreed = po.agreedDiscountPercent;
  const [draftPct, setPct] = useState(offer?.percent ?? (isLate ? 5 : 2));
  const pct = locked ? offer.percent : draftPct;
  const [lenderId, setLenderId] = useState(isLate ? 'deccan' : 'shakti');
  const [confirmLoan, setConfirmLoan] = useState(false);
  const [busy, setBusy] = useState(null);

  const base = po.outstanding;
  const discount = round2((base * pct) / 100);
  const net = round2(base - discount);
  const buyerYield = annualised(discount, net, po.dueInDays);
  const nbfcYield = annualised(discount, net, 30);
  const lender = meta.lenders.find((l) => l.id === lenderId);
  const loanDue = new Date(new Date(meta.demoNow).getTime() + 30 * 86400000).toISOString();

  async function act(key, fn) {
    setBusy(key);
    await fn();
    setBusy(null);
  }

  return (
    <div className={`rounded-2xl border p-4 ${isLate ? 'border-rose-200 bg-rose-50/40' : 'border-emerald-200 bg-emerald-50/40'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-navy">
          <Percent className="h-4 w-4 text-emerald-600" /> Dynamic Discount Calculator
        </div>
        {isLate && (
          <Tooltip text={RECOVERY_TOOLTIP}>
            <Badge color="rose" className="cursor-help">
              <ShieldAlert className="h-3 w-3" /> Recovery Micro-Loan (Late-Settlement Option) <Info className="h-3 w-3" />
            </Badge>
          </Tooltip>
        )}
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-600">Discount % {locked && <span className="text-[11px] text-slate-400">(locked to the {offer.status === 'ACCEPTED' ? 'agreed' : 'proposed'} %)</span>}</span>
          <span className="rounded-md bg-navy px-2 py-0.5 text-sm font-bold tabular-nums text-white">{pct.toFixed(2)}%</span>
        </div>
        <input type="range" min="0.5" max="10" step={locked ? 'any' : '0.25'} value={pct} disabled={locked} onChange={(e) => setPct(Number(e.target.value))} className="mt-2 w-full disabled:opacity-50" aria-label="Discount percent" />
        <div className="flex justify-between text-[10px] text-slate-400">
          <span>0.5%</span>
          <span>10%</span>
        </div>
      </div>

      <div className="mt-3 divide-y divide-slate-200/70 rounded-xl bg-white">
        <div className="flex justify-between px-3 py-2 text-sm">
          <span className="text-slate-500">Original Unpaid Credit Balance</span>
          <Money value={base} className="font-semibold" />
        </div>
        <div className="flex justify-between px-3 py-2 text-sm">
          <span className="text-slate-500">Discount Amount ({pct}%)</span>
          <Money value={-discount} className="font-semibold text-rose-600" />
        </div>
        <div className="flex justify-between px-3 py-2.5">
          <span className="font-semibold text-navy">Net Discounted Amount Payable Today</span>
          <Money value={net} className="text-lg font-extrabold text-emerald-600" />
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {isLate ? (
          <>
            Recovery view: seller receives <b className="tabular-nums">{formatINR(net)}</b> today on a bill that is <b>{po.daysOverdue} days late</b>, instead of chasing <span className="tabular-nums">{formatINR(base)}</span> through notices or litigation. NBFC effective yield on a 30-day loan: <b className="tabular-nums">{nbfcYield}% p.a.</b>
          </>
        ) : (
          <>
            Paying {po.dueInDays} days early, the buyer earns an effective annualised saving of <b className="tabular-nums">{buyerYield ?? '—'}% p.a.</b>; via NBFC, the lender's 30-day yield is <b className="tabular-nums">{nbfcYield}% p.a.</b>
          </>
        )}
      </p>

      <div className="mt-4">
        <DiscountAgreement
          poId={po.id}
          poNumber={po.poNumber}
          offer={offer}
          otherName={isBuyer ? po.sellerName : po.buyerName}
          pct={pct}
          net={net}
          isSeller={!isBuyer}
        />
      </div>

      {isBuyer ? (
        <div className={`mt-4 grid gap-3 sm:grid-cols-2 ${agreed == null ? 'opacity-60' : ''}`}>
          {agreed == null && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 sm:col-span-2">
              <Lock className="h-3.5 w-3.5" /> Both settlement paths unlock once {po.sellerName} approves the discount.
            </div>
          )}
          <div className="rounded-xl border border-emerald-200 bg-white p-3">
            <div className="flex items-center gap-1.5 text-sm font-bold text-navy">
              <Zap className="h-4 w-4 text-emerald-500" /> Path 1 · Pay right away
            </div>
            <p className="mt-1 text-xs text-slate-500">Pay the discounted amount now via Razorpay Test Mode. Invoice is marked SETTLED.</p>
            <Button className="mt-3 w-full" icon={Zap} disabled={agreed == null} loading={busy === 'pay'} onClick={() => act('pay', () => pay({ purpose: 'PO_DISCOUNT', refId: po.id, discountPercent: agreed }))}>
              Pay {formatINR(net)} Right Away
            </Button>
          </div>
          <div className="rounded-xl border border-violet-200 bg-white p-3">
            <div className="flex items-center gap-1.5 text-sm font-bold text-navy">
              <Landmark className="h-4 w-4 text-violet-500" /> Path 2 · {isLate ? 'Recovery ' : ''}30-Day NBFC Micro Loan
            </div>
            <p className="mt-1 text-xs text-slate-500">No cash today? The NBFC pays the seller now; the discount is the NBFC's fee; you repay the full principal in 30 days.</p>
            <select className="input mt-2 py-1.5 text-xs" value={lenderId} onChange={(e) => setLenderId(e.target.value)}>
              {meta.lenders.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            {!confirmLoan ? (
              <Button className="mt-2 w-full" variant="violet" icon={Landmark} disabled={agreed == null} onClick={() => setConfirmLoan(true)}>
                Take 30-Day Micro Loan
              </Button>
            ) : (
              <div className="mt-2 space-y-1 rounded-lg bg-violet-50 p-2 text-xs text-violet-900">
                <div className="flex justify-between">
                  <span>{lender?.name} pays seller today</span>
                  <b className="tabular-nums">{formatINR(net)}</b>
                </div>
                <div className="flex justify-between">
                  <span>NBFC fee (= discount)</span>
                  <b className="tabular-nums">{formatINR(discount)}</b>
                </div>
                <div className="flex justify-between">
                  <span>You repay by {formatDate(loanDue)}</span>
                  <b className="tabular-nums">{formatINR(base)}</b>
                </div>
                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" onClick={() => setConfirmLoan(false)}>
                    Back
                  </Button>
                  <Button
                    size="sm"
                    variant="violet"
                    className="flex-1"
                    icon={CheckCircle2}
                    loading={busy === 'loan'}
                    onClick={() =>
                      act('loan', () =>
                        run(
                          () => post(`/pos/${po.id}/nbfc-micro-loan`, { discountPercent: agreed, lenderId }),
                          (r) => `${r.loan.loanNumber}: ${lender?.name} paid ${po.sellerName} ${formatINR(r.loan.disbursedAmount)}. Repay ${formatINR(r.loan.principal)} in 30 days.`
                        )
                      )
                    }
                  >
                    Confirm Micro Loan
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-500">
          {agreed != null
            ? `${po.buyerName} can now pay ${formatINR(net)} instantly or settle through an NBFC micro-loan — you get paid either way.`
            : `Once a discount is agreed, ${po.buyerName} can pay ${formatINR(net)} instantly or settle through an NBFC micro-loan. Nothing is discounted without your approval.`}
        </p>
      )}
    </div>
  );
}
