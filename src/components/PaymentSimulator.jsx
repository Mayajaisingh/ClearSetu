import { useState } from 'react';
import { CreditCard, Smartphone, Building2, ShieldCheck, Loader2, CheckCircle2, X, Lock } from 'lucide-react';
import { formatINR } from '../lib/format.js';

const METHODS = [
  { id: 'upi', label: 'UPI', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'netbanking', label: 'Netbanking', icon: Building2 },
];
const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Indian Bank', 'Axis Bank'];

/** Razorpay-style Test Mode checkout used when RAZORPAY_KEY_ID / SECRET are not configured. */
export default function PaymentSimulator({ order, onSuccess, onCancel, onFailure }) {
  const [method, setMethod] = useState('upi');
  const [stage, setStage] = useState('form');
  const [upi, setUpi] = useState('success@razorpay');
  const [bank, setBank] = useState(BANKS[0]);

  function submit(fail = false) {
    setStage('processing');
    setTimeout(() => {
      if (fail) {
        onFailure();
        return;
      }
      setStage('success');
      setTimeout(
        () =>
          onSuccess({
            razorpay_order_id: order.orderId,
            razorpay_payment_id: `pay_SIM${Math.random().toString(36).slice(2, 12).toUpperCase()}`,
            razorpay_signature: 'simulated_test_mode',
          }),
        900
      );
    }, 1300);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navy/70 p-4 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl animate-pop-in">
        <div className="relative bg-[#072654] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <img src="/favicon.svg" alt="" className="h-10 w-10 rounded-lg bg-white/10 p-0.5" />
            <div className="min-w-0">
              <div className="font-bold">ClearSetu</div>
              <div className="truncate text-xs text-blue-200">{order.description}</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div className="text-2xl font-extrabold tabular-nums">{formatINR(order.amount)}</div>
            <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase text-navy">Test Mode</span>
          </div>
          {stage === 'form' && (
            <button type="button" onClick={onCancel} className="absolute right-3 top-3 rounded-full p-1 text-blue-200 hover:bg-white/10 hover:text-white" aria-label="Cancel payment">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {stage === 'form' && (
          <div className="p-5">
            <div className="text-xs text-slate-500">
              Paying <b className="text-slate-700">{order.payeeName}</b> · Order <span className="font-mono">{order.orderId}</span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {METHODS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMethod(id)}
                  className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-xs font-semibold ${method === id ? 'border-[#3395FF] bg-blue-50 text-[#072654]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
            <div className="mt-4 space-y-3">
              {method === 'upi' && (
                <div>
                  <label className="label" htmlFor="upi">UPI ID</label>
                  <input id="upi" className="input font-mono" value={upi} onChange={(e) => setUpi(e.target.value)} />
                </div>
              )}
              {method === 'card' && (
                <>
                  <div>
                    <label className="label">Card number</label>
                    <input className="input font-mono tabular-nums" defaultValue="4111 1111 1111 1111" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input className="input font-mono" defaultValue="12/30" aria-label="Expiry" />
                    <input className="input font-mono" defaultValue="123" aria-label="CVV" />
                  </div>
                </>
              )}
              {method === 'netbanking' && (
                <div>
                  <label className="label" htmlFor="bank">Bank</label>
                  <select id="bank" className="input" value={bank} onChange={(e) => setBank(e.target.value)}>
                    {BANKS.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <button type="button" onClick={() => submit(false)} className="mt-5 w-full rounded-lg bg-[#3395FF] py-3 text-sm font-bold text-white shadow hover:bg-[#2384ec]">
              Pay {formatINR(order.amount)}
            </button>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <Lock className="h-3 w-3" /> Secured by Razorpay (simulated)
              </span>
              <button type="button" onClick={() => submit(true)} className="hover:text-rose-600 hover:underline">
                Simulate failure
              </button>
            </div>
            {order.fallbackReason && <div className="mt-2 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">Live Razorpay unavailable ({order.fallbackReason}) — using simulator.</div>}
          </div>
        )}

        {stage === 'processing' && (
          <div className="flex flex-col items-center gap-3 p-10 text-sm text-slate-600">
            <Loader2 className="h-10 w-10 animate-spin text-[#3395FF]" />
            Processing payment…
          </div>
        )}

        {stage === 'success' && (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <CheckCircle2 className="h-14 w-14 text-emerald-500" />
            <div className="text-lg font-bold text-navy">Payment Successful</div>
            <div className="flex items-center gap-1 text-xs text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5" /> Verifying with ClearSetu…
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
