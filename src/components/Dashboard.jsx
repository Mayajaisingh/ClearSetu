import { ArrowDownLeft, ArrowUpRight, ArrowRightLeft, Landmark, AlertTriangle, Plus, FastForward, RotateCcw, ShieldCheck, BadgeCheck, Building2, ChevronRight, Sparkles } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { formatINR, LATE_STATUSES } from '../lib/format.js';
import { Button, Money } from './ui.jsx';
import POTable from './POTable.jsx';

function KpiCard({ icon: Icon, label, value, sub, tone, onClick }) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    sky: 'bg-sky-50 text-sky-600',
    violet: 'bg-violet-50 text-violet-600',
    rose: 'bg-rose-50 text-rose-600',
  };
  return (
    <button type="button" onClick={onClick} className="card group p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className={`rounded-lg p-1.5 ${tones[tone]}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3 text-2xl font-extrabold tabular-nums text-navy">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{sub}</div>
    </button>
  );
}

export default function Dashboard() {
  const { data, user, setTab, openPO, openCreate, advanceDay, resetDemo } = useApp();
  const k = data.kpis;
  const pendingOtp = data.pos.filter((p) => p.status === 'PENDING_OTP' && p.buyerId === user.id);
  const advanceDue = data.pos.filter((p) => p.buyerId === user.id && p.advanceDue > 0);
  const late = data.pos.filter((p) => LATE_STATUSES.includes(p.status));
  const exposure = data.pos.filter((p) => p.buyerId === user.id).reduce((s, p) => s + (p.status === 'PENDING_OTP' ? p.creditAmount : p.outstanding), 0);
  const utilisation = Math.min(100, Math.round((exposure / user.creditLimit) * 100));

  return (
    <div className="space-y-6">
      {/* Profile strip */}
      <div className="card flex flex-wrap items-center gap-x-8 gap-y-4 bg-gradient-to-r from-navy to-navy-800 p-5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500 text-xl font-extrabold text-navy">{user.businessName[0]}</div>
          <div>
            <div className="text-xl font-extrabold">{user.businessName}</div>
            <div className="text-xs text-slate-300">
              {user.ownerName} · {user.city} · {user.sector}
            </div>
          </div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-4 text-xs sm:grid-cols-4">
          <div>
            <div className="text-slate-400">GSTIN</div>
            <div className="font-mono font-semibold">{user.gstin}</div>
          </div>
          <div>
            <div className="text-slate-400">Udyam</div>
            <div className="font-mono font-semibold">{user.udyam}</div>
          </div>
          <div>
            <div className="text-slate-400">Trust Score</div>
            <div className="flex items-center gap-1 text-lg font-extrabold tabular-nums text-emerald-400">
              <BadgeCheck className="h-4 w-4" /> {user.trustScore}
              <span className="text-xs font-medium text-slate-400">/ 900</span>
            </div>
          </div>
          <div>
            <div className="text-slate-400">Trade-credit limit used</div>
            <div className="font-semibold tabular-nums">
              {formatINR(exposure)} / {formatINR(user.creditLimit)}
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className={`h-full rounded-full ${utilisation > 80 ? 'bg-rose-400' : utilisation > 50 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${utilisation}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={Plus} onClick={openCreate}>
          Create OTP Purchase Order
        </Button>
        <Button variant="outline" icon={FastForward} onClick={advanceDay} title="Move the demo clock forward by one day — POs past due become OVERDUE, then DEFAULTED after 15 days">
          Simulate 1 Day Forward
        </Button>
        <Button variant="amber" icon={RotateCcw} onClick={resetDemo}>
          Reset Demo
        </Button>
        <span className="text-xs text-slate-400">Tip: use “Mark Overdue” on any active PO to demo the recovery flows live.</span>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard icon={ArrowDownLeft} tone="emerald" label="Total Receivables" value={<Money value={k.totalReceivables} />} sub={`${k.receivablesCount} invoice(s) owed to you`} onClick={() => setTab('pos')} />
        <KpiCard icon={ArrowUpRight} tone="sky" label="Total Payables" value={<Money value={k.totalPayables} />} sub={`${k.payablesCount} invoice(s) you owe`} onClick={() => setTab('pos')} />
        <KpiCard
          icon={ArrowRightLeft}
          tone="amber"
          label="Cashflow Overlaps"
          value={
            <span>
              {k.overlapCount} <span className="text-base font-bold text-slate-400">·</span> <Money value={k.overlapAmount} className="text-lg" />
            </span>
          }
          sub={k.overlapCount ? 'Bridge with NBFC at 0.5–1%' : 'No timing gaps detected'}
          onClick={() => setTab('overlaps')}
        />
        <KpiCard icon={Landmark} tone="violet" label="Active Loans" value={<Money value={k.activeLoansAmount} />} sub={`${k.activeLoansCount} outstanding NBFC loan(s)`} onClick={() => setTab('loans')} />
        <KpiCard icon={AlertTriangle} tone="rose" label="Overdue / Defaulted" value={<Money value={k.lateAmount} />} sub={`${k.lateCount} invoice(s) · recovery options available`} onClick={() => setTab('pos')} />
      </div>

      {/* Smart alerts */}
      <div className="grid gap-4 lg:grid-cols-3">
        {data.overlaps.slice(0, 1).map((o) => (
          <button key={o.id} type="button" onClick={() => setTab('overlaps')} className="card flex items-start gap-3 border-amber-200 bg-amber-50/60 p-4 text-left hover:shadow-md">
            <Sparkles className="mt-0.5 h-5 w-5 text-amber-500" />
            <div className="flex-1 text-sm">
              <div className="font-bold text-navy">{o.overlapDays}-day cashflow overlap detected</div>
              <div className="text-slate-600">
                You pay {o.payable.counterpartyName} <Money value={o.payable.amount} className="font-semibold" /> in {o.payable.dueInDays} days, but {o.receivable.counterpartyName} pays you in {o.receivable.dueInDays} days.
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        ))}
        {pendingOtp.map((po) => (
          <button key={po.id} type="button" onClick={() => openPO(po.id)} className="card flex items-start gap-3 border-sky-200 bg-sky-50/60 p-4 text-left hover:shadow-md">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-sky-500" />
            <div className="flex-1 text-sm">
              <div className="font-bold text-navy">{po.poNumber} awaits your OTP verification</div>
              <div className="text-slate-600">
                {po.sellerName} · <Money value={po.totalAmount} className="font-semibold" /> · {po.billPhotoCount} bill photo(s) to inspect
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        ))}
        {advanceDue.map((po) => (
          <button key={po.id} type="button" onClick={() => openPO(po.id)} className="card flex items-start gap-3 border-emerald-200 bg-emerald-50/60 p-4 text-left hover:shadow-md">
            <Building2 className="mt-0.5 h-5 w-5 text-emerald-500" />
            <div className="flex-1 text-sm">
              <div className="font-bold text-navy">Part-advance due on {po.poNumber}</div>
              <div className="text-slate-600">
                Pay <Money value={po.advanceDue} className="font-semibold" /> to {po.sellerName} via Razorpay
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        ))}
        {late.map((po) => (
          <button key={po.id} type="button" onClick={() => openPO(po.id)} className="card flex items-start gap-3 border-rose-200 bg-rose-50/60 p-4 text-left hover:shadow-md">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-rose-500" />
            <div className="flex-1 text-sm">
              <div className="font-bold text-navy">
                {po.poNumber} {po.status === 'DEFAULTED' ? 'defaulted' : 'overdue'} · {po.daysOverdue} days late
              </div>
              <div className="text-slate-600">
                {po.sellerId === user.id ? `${po.buyerName} owes you` : `You owe ${po.sellerName}`} <Money value={po.outstanding} className="font-semibold" />. Recovery discount, micro-loan{po.sellerId === user.id ? ' & free consultation' : ''} available.
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        ))}
      </div>

      {/* Recent POs */}
      <div className="card">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="font-bold text-navy">Recent Purchase Orders</h2>
          <button type="button" onClick={() => setTab('pos')} className="text-xs font-semibold text-emerald-700 hover:underline">
            View all →
          </button>
        </div>
        <POTable pos={data.pos.slice(0, 8)} />
      </div>
    </div>
  );
}
