import { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, IndianRupee, HandCoins, TimerOff, Scale, Phone, MessageSquare, Image as ImageIcon, Clock, Landmark, CheckCircle2, ArrowRight, Loader2, X } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { api, post } from '../lib/api.js';
import { formatINR, formatDate, formatDateTime, dueLabel, OPEN_STATUSES, LATE_STATUSES } from '../lib/format.js';
import { collectPayment, markOverdue, requestConsultation, payAdvance } from '../lib/actions.js';
import { Button, Modal, Money, StatusPill, Row, SectionTitle, Badge } from './ui.jsx';
import DiscountCalculator from './DiscountCalculator.jsx';

function Party({ label, name, gstin, you }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-0.5 flex items-center gap-2 font-bold text-navy">
        {name} {you && <Badge color="emerald">You</Badge>}
      </div>
      <div className="font-mono text-xs text-slate-500">GSTIN {gstin}</div>
    </div>
  );
}

export default function PODetailModal({ poId, onClose }) {
  const ctx = useApp();
  const { data, user, meta, run } = ctx;
  const po = data.pos.find((p) => p.id === poId);
  const [photos, setPhotos] = useState(null);
  const [zoom, setZoom] = useState(null);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(null);
  const [partAmount, setPartAmount] = useState('');

  useEffect(() => {
    let alive = true;
    setPhotos(null);
    api(`/pos/${poId}`)
      .then((r) => alive && setPhotos(r.po.billPhotos))
      .catch(() => alive && setPhotos([]));
    return () => {
      alive = false;
    };
  }, [poId]);

  if (!po) {
    return (
      <Modal title="Purchase order" onClose={onClose} width="max-w-md">
        <div className="text-sm text-slate-500">This purchase order is not available (the demo may have been reset).</div>
      </Modal>
    );
  }

  const isSeller = po.sellerId === user.id;
  const isBuyer = po.buyerId === user.id;
  const isOpen = OPEN_STATUSES.includes(po.status);
  const isLate = LATE_STATUSES.includes(po.status);
  const s = po.settlement;

  async function act(key, fn) {
    setBusy(key);
    try {
      return await fn();
    } finally {
      setBusy(null);
    }
  }

  async function verifyOtp() {
    await act('otp', () =>
      run(() => post(`/pos/${po.id}/verify-otp`, { otp }), po.advanceAmount > 0 ? `OTP verified! Pay the ${formatINR(po.advanceAmount)} part-advance now.` : 'OTP verified — trade credit is now active')
    );
  }

  return (
    <Modal
      title={
        <span className="flex flex-wrap items-center gap-2">
          {po.poNumber} <StatusPill status={po.status} />
          <Badge color={isSeller ? 'emerald' : 'sky'}>{isSeller ? 'You are the Seller' : 'You are the Buyer'}</Badge>
        </span>
      }
      subtitle={`${po.description} · created ${formatDate(po.createdAt)}`}
      onClose={onClose}
      width="max-w-5xl"
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
        {/* Left column: details */}
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Party label="Seller" name={po.sellerName} gstin={po.sellerGstin} you={isSeller} />
            <Party label="Buyer" name={po.buyerName} gstin={po.buyerGstin} you={isBuyer} />
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <SectionTitle>Order & Split</SectionTitle>
            <Row label="Item">{po.description}</Row>
            <Row label="Quantity × Unit price">
              <span className="tabular-nums">
                {po.quantity.toLocaleString('en-IN')} {po.unit} × {formatINR(po.unitPrice)}
              </span>
            </Row>
            <Row label="Total Amount" strong>
              <Money value={po.totalAmount} />
            </Row>
            <div className="my-2 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className="bg-emerald-500" style={{ width: `${po.advancePercent}%` }} />
              <div className="flex-1 bg-sky-400" />
            </div>
            <Row label={`Part-Advance (${po.advancePercent}%)`}>
              <Money value={po.advanceAmount} />{' '}
              {po.advanceAmount > 0 && (
                <span className={`ml-1 text-xs ${po.advancePaid >= po.advanceAmount ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {po.advancePaid >= po.advanceAmount ? '✓ paid' : po.status === 'PENDING_OTP' ? 'due after OTP' : 'pending'}
                </span>
              )}
            </Row>
            <Row label={`Trade Credit (${po.creditPeriodDays} days)`}>
              <Money value={po.creditAmount} />
            </Row>
            {po.creditPaid > 0 && (
              <Row label="Credit paid so far">
                <Money value={po.creditPaid} className="text-emerald-600" />
              </Row>
            )}
            <Row label="Due date">
              <span className={isLate ? 'font-semibold text-rose-600' : ''}>
                {po.dueDate ? `${formatDate(po.dueDate)} · ${dueLabel(po.dueInDays)}` : `${po.creditPeriodDays} days after OTP verification`}
              </span>
            </Row>
            {isOpen && (
              <Row label="Outstanding now" strong>
                <Money value={po.outstanding} className={isLate ? 'text-rose-600' : ''} />
              </Row>
            )}
            {po.verifiedAt && (
              <Row label="OTP verified at">
                <span className="text-emerald-700">✓ {formatDateTime(po.verifiedAt)}</span>
              </Row>
            )}
          </div>

          <div>
            <SectionTitle icon={ImageIcon}>Bill / Goods Photos</SectionTitle>
            {photos === null ? (
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading photos…
              </div>
            ) : photos.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-400">No photos attached.</div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((p) => (
                  <button key={p.id} type="button" onClick={() => setZoom(p)} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left transition hover:shadow-md">
                    <img src={p.dataUrl} alt={p.name} className="h-32 w-full object-cover object-top" />
                    <div className="truncate px-2 py-1 text-[11px] text-slate-500">{p.name}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <SectionTitle icon={Clock}>Timeline</SectionTitle>
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {[...po.timeline].reverse().map((t, i) => (
                <li key={i} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                  <div className="text-slate-700">{t.text}</div>
                  <div className="text-[11px] text-slate-400">{formatDateTime(t.at)}</div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Right column: actions */}
        <div className="space-y-4">
          {po.status === 'PENDING_OTP' && isBuyer && (
            <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-navy">
                  <ShieldCheck className="h-5 w-5 text-amber-600" /> Buyer OTP Verification
                </div>
                <span className="rounded-full bg-navy px-3 py-1 text-xs font-bold text-amber-300">Demo OTP: {meta.demoOtp}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Inspect the PO details, the {formatINR(po.advanceAmount)} advance / {formatINR(po.creditAmount)} credit split and the attached bill photos. Entering the OTP confirms goods received and activates {po.creditPeriodDays}-day trade credit.
              </p>
              <div className="mt-4 flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    className="input pl-9 text-lg font-bold tracking-[0.5em] tabular-nums"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="••••"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    onKeyDown={(e) => e.key === 'Enter' && otp.length === 4 && verifyOtp()}
                    aria-label="OTP"
                  />
                </div>
                <Button variant="amber" icon={ShieldCheck} loading={busy === 'otp'} disabled={otp.length !== 4} onClick={verifyOtp}>
                  Verify
                </Button>
              </div>
              <button type="button" onClick={() => setOtp(meta.demoOtp)} className="mt-2 text-xs font-semibold text-amber-800 hover:underline">
                Auto-fill demo OTP
              </button>
            </div>
          )}

          {po.status === 'PENDING_OTP' && isSeller && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              <div className="flex items-center gap-2 font-bold">
                <Clock className="h-4 w-4" /> Waiting for {po.buyerName} to verify with OTP
              </div>
              <p className="mt-1">Log in as the buyer (demo OTP {meta.demoOtp}) to verify. You'll get a notification the moment it's verified.</p>
            </div>
          )}

          {isOpen && isBuyer && po.advanceDue > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
              <div>
                <div className="font-bold text-navy">Part-Advance payable now</div>
                <div className="text-sm text-slate-600">
                  <Money value={po.advanceDue} className="font-semibold" /> ({po.advancePercent}%) to {po.sellerName}
                </div>
              </div>
              <Button icon={IndianRupee} loading={busy === 'adv'} onClick={() => act('adv', () => payAdvance(ctx, po))}>
                Pay Advance via Razorpay
              </Button>
            </div>
          )}

          {isOpen && (
            <div className="flex flex-wrap gap-2">
              {isBuyer && (
                <>
                  <Button icon={IndianRupee} loading={busy === 'full'} onClick={() => act('full', () => ctx.pay({ purpose: 'PO_CREDIT', refId: po.id }))}>
                    Pay Now {formatINR(po.outstanding)}
                  </Button>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="1"
                      max={po.outstanding}
                      className="input w-32 py-1.5 tabular-nums"
                      placeholder="Part amount"
                      value={partAmount}
                      onChange={(e) => setPartAmount(e.target.value)}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!(Number(partAmount) > 0 && Number(partAmount) <= po.outstanding)}
                      loading={busy === 'part'}
                      onClick={() =>
                        act('part', async () => {
                          const r = await ctx.pay({ purpose: 'PO_CREDIT', refId: po.id, amount: Number(partAmount) });
                          if (r) setPartAmount('');
                        })
                      }
                    >
                      Pay part
                    </Button>
                  </div>
                </>
              )}
              {isSeller && (
                <Button variant="navy" icon={HandCoins} loading={busy === 'collect'} onClick={() => act('collect', () => collectPayment(ctx, po))}>
                  Collect Payment
                </Button>
              )}
              {po.status !== 'DEFAULTED' && (
                <Button variant="outline" icon={TimerOff} loading={busy === 'od'} onClick={() => act('od', () => markOverdue(ctx, po))} title="Demo helper">
                  {po.status === 'OVERDUE' ? 'Mark Defaulted (demo)' : 'Mark Overdue (demo)'}
                </Button>
              )}
            </div>
          )}

          {isOpen && po.outstanding > 0 && <DiscountCalculator key={`${po.id}-${po.discountOffer?.at || ''}-${po.discountOffer?.status || ''}`} po={po} />}

          {isLate && isSeller && (
            <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
              <div className="flex items-center gap-2 font-bold text-navy">
                <Scale className="h-5 w-5 text-violet-600" /> Consult Recovery Specialist
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {meta.consultant.name} starts with a <b>free (₹0)</b> consultation recommending zero-fee steps. Paid actions are proposed only if needed — and only with your explicit consent.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {po.consultationId ? (
                  <Button variant="violet" icon={ArrowRight} onClick={() => ctx.openConsult(po.consultationId)}>
                    Open Consultant Workspace
                  </Button>
                ) : (
                  <>
                    <Button variant="violet" icon={MessageSquare} loading={busy === 'cText'} onClick={() => act('cText', () => requestConsultation(ctx, po, 'TEXT'))}>
                      Consult via Text
                    </Button>
                    <Button variant="outline" icon={Phone} loading={busy === 'cCall'} onClick={() => act('cCall', () => requestConsultation(ctx, po, 'CALL'))}>
                      Request a Call
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}

          {s && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-center gap-2 font-bold text-emerald-800">
                <CheckCircle2 className="h-5 w-5" />
                {s.via === 'OVERLAP_BRIDGE' ? 'Settled via Cashflow Overlap Bridge' : s.via === 'NBFC_MICRO_LOAN' ? `Settled via ${s.recovery ? 'Recovery ' : ''}NBFC Micro-Loan` : s.discountPercent ? 'Settled early at a discount' : 'Settled in full'}
              </div>
              <div className="mt-3 rounded-xl bg-white px-3 py-1">
                {s.lenderName && (
                  <Row label="Lender NBFC">
                    <span className="flex items-center gap-1">
                      <Landmark className="h-3.5 w-3.5 text-violet-500" /> {s.lenderName}
                    </span>
                  </Row>
                )}
                {s.discountPercent > 0 && (
                  <Row label={`Discount (${s.discountPercent}%)`}>
                    <Money value={s.discountAmount} />
                  </Row>
                )}
                {s.sellerReceived != null && (
                  <Row label="Seller received" strong>
                    <Money value={s.sellerReceived} />
                  </Row>
                )}
                {s.paidAmount != null && (
                  <Row label="Amount paid" strong>
                    <Money value={s.paidAmount} />
                  </Row>
                )}
                {s.linkedReceivablePoNumber && <Row label="Repaid from receivable">{s.linkedReceivablePoNumber}</Row>}
                <Row label="Settled on">{formatDateTime(s.at)}</Row>
              </div>
              {s.loanId && (
                <Button size="sm" variant="outline" className="mt-3" icon={Landmark} onClick={() => ctx.setTab('loans') || onClose()}>
                  View in Outstanding Loans
                </Button>
              )}
            </div>
          )}

          {po.payments?.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-4">
              <SectionTitle icon={IndianRupee}>Payments</SectionTitle>
              {po.payments.map((p) => (
                <Row key={p.id} label={`${p.purpose === 'PO_ADVANCE' ? 'Advance' : p.purpose === 'PO_DISCOUNT' ? 'Discounted settlement' : 'Payment'} · ${formatDate(p.at)}`}>
                  <Money value={p.amount} />
                </Row>
              ))}
            </div>
          )}
        </div>
      </div>

      {zoom && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navy/80 p-4" onClick={() => setZoom(null)}>
          <div className="relative max-h-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <img src={zoom.dataUrl} alt={zoom.name} className="max-h-[85vh] rounded-xl bg-white shadow-2xl" />
            <div className="mt-2 text-center text-sm text-slate-200">{zoom.name}</div>
            <button type="button" onClick={() => setZoom(null)} className="absolute -right-3 -top-3 rounded-full bg-white p-1.5 text-navy shadow" aria-label="Close preview">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
