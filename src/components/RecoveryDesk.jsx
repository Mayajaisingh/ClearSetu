import { useEffect, useRef, useState } from 'react';
import { Scale, Phone, MessageSquare, Send, CheckCircle2, Circle, Copy, ShieldCheck, IndianRupee, Clock, Headphones, AlertTriangle, Gavel } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { post } from '../lib/api.js';
import { formatINR, formatDateTime, formatDate } from '../lib/format.js';
import { requestConsultation } from '../lib/actions.js';
import { Button, Money, StatusPill, EmptyState, Badge } from './ui.jsx';

const STAGES = [
  { key: 'free', label: 'Free Consultation', sub: '₹0 · zero-fee steps' },
  { key: 'quote', label: 'Paid Quote & Consent', sub: 'You approve the fee' },
  { key: 'started', label: 'Process Started', sub: 'After Razorpay payment' },
];
const stageIndex = (s) => (s === 'FREE_CONSULTATION' ? 0 : s === 'QUOTE_SENT' || s === 'AWAITING_PAYMENT' ? 1 : s === 'PROCESS_STARTED' ? 2 : -1);

function templates(c, user) {
  return {
    call: `Namaste, this is ${user.ownerName} from ${user.businessName}. I'm calling about invoice ${c.poNumber} for ${formatINR(c.amount)}, which is now overdue. Could you please confirm a specific payment date today?`,
    reminder: `Dear ${c.buyerName} Accounts Team,\n\nThis is a formal reminder that invoice ${c.poNumber} for ${formatINR(c.amount)} is overdue. Under Section 15-16 of the MSMED Act, 2006, payments to MSME suppliers must be made within 45 days, failing which compound interest at 3x the RBI bank rate applies. Additionally, under GST rules, input tax credit must be reversed if the supplier is not paid within 180 days.\n\nKindly release the payment at the earliest.\n\nRegards,\n${user.ownerName}, ${user.businessName} (GSTIN ${user.gstin})`,
    warning: `Dear ${c.buyerName},\n\nDespite our calls and reminders, invoice ${c.poNumber} (${formatINR(c.amount)}) remains unpaid. If payment is not received within 48 hours, we will initiate formal escalation, including an advocate's legal notice and a reference to the MSME Facilitation Council.\n\n${user.ownerName}, ${user.businessName}`,
  };
}

function Stepper({ status }) {
  const idx = stageIndex(status);
  return (
    <div className="grid grid-cols-3 gap-2">
      {STAGES.map((s, i) => {
        const done = idx > i || (idx === 2 && i === 2);
        const active = idx === i && !done;
        return (
          <div key={s.key} className={`rounded-xl border px-3 py-2 ${done ? 'border-emerald-200 bg-emerald-50' : active ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
            <div className="flex items-center gap-1.5 text-xs font-bold text-navy">
              {done ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] text-white ${active ? 'bg-amber-500' : 'bg-slate-300'}`}>{i + 1}</span>}
              Step {i + 1}
            </div>
            <div className="mt-0.5 text-xs font-semibold text-slate-700">{s.label}</div>
            <div className="text-[10px] text-slate-500">{s.sub}</div>
          </div>
        );
      })}
    </div>
  );
}

function Workspace({ c }) {
  const { user, meta, run, pay, toast, openPO } = useApp();
  const [text, setText] = useState('');
  const [phone, setPhone] = useState(user.phone || '');
  const [slot, setSlot] = useState('Within 15 minutes');
  const [busy, setBusy] = useState(null);
  const chatRef = useRef(null);
  const tpl = templates(c, user);
  const allDone = c.steps.every((s) => s.done);
  const isOpen = c.status !== 'CLOSED';

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [c.messages.length, c.id]);

  async function act(key, path, body, msg) {
    setBusy(key);
    await run(() => post(`/consultants/${c.id}/${path}`, body), msg);
    setBusy(null);
  }

  async function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    await act('msg', 'message', { text: t });
  }

  async function agreeAndPay() {
    setBusy('pay');
    const ok = await run(() => post(`/consultants/${c.id}/consent`));
    if (ok) {
      const paid = await pay({ purpose: 'CONSULT_FEE', refId: c.id });
      if (paid) toast(`${c.quote.title} started — track it in the recovery timeline`);
    }
    setBusy(null);
  }

  function copy(t) {
    navigator.clipboard?.writeText(t).then(() => toast('Template copied to clipboard', 'info'), () => toast('Copy failed', 'error'));
  }

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-100 text-lg font-bold text-violet-700">
              {c.consultant.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
            </div>
            <div>
              <div className="font-bold text-navy">{c.consultant.name}</div>
              <div className="text-xs text-slate-500">
                {c.consultant.title} · {c.consultant.experience}
              </div>
              <div className="text-[11px] text-slate-400">Speaks {Array.isArray(c.consultant.languages) ? c.consultant.languages.join(', ') : c.consultant.languages}</div>
            </div>
          </div>
          <div className="text-right">
            <StatusPill status={c.status} />
            <div className="mt-1 text-xs text-slate-500">
              <button type="button" className="font-semibold text-emerald-700 hover:underline" onClick={() => openPO(c.poId)}>
                {c.poNumber}
              </button>{' '}
              · {c.buyerName} · <Money value={c.amount} className="font-semibold text-navy" />
            </div>
          </div>
        </div>
        <div className="mt-4">
          <Stepper status={c.status} />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        {/* Chat */}
        <div className="card flex h-[560px] flex-col">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 text-sm font-semibold text-navy">
            <MessageSquare className="h-4 w-4 text-violet-500" /> Live chat with {c.consultant.name}
            <span className="ml-auto flex items-center gap-1 text-[11px] font-medium text-emerald-600">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> online
            </span>
          </div>
          <div ref={chatRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-4 py-4 scrollbar-thin">
            {c.messages.map((m) =>
              m.from === 'system' ? (
                <div key={m.id} className="mx-auto max-w-[90%] rounded-lg bg-slate-200/70 px-3 py-1.5 text-center text-[11px] text-slate-600">
                  {m.text}
                </div>
              ) : (
                <div key={m.id} className={`flex ${m.from === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${m.from === 'user' ? 'rounded-br-sm bg-emerald-500 text-white' : 'rounded-bl-sm bg-white text-slate-700'}`}>
                    <div className="whitespace-pre-line">{m.text}</div>
                    <div className={`mt-1 text-[10px] ${m.from === 'user' ? 'text-emerald-100' : 'text-slate-400'}`}>{formatDateTime(m.at)}</div>
                  </div>
                </div>
              )
            )}
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-slate-200 p-3">
            <input className="input" placeholder={isOpen ? 'Ask about the buyer, MSME rules, next steps…' : 'Consultation closed'} value={text} onChange={(e) => setText(e.target.value)} disabled={!isOpen} />
            <Button type="submit" icon={Send} loading={busy === 'msg'} disabled={!isOpen || !text.trim()}>
              Send
            </Button>
          </form>
        </div>

        <div className="space-y-4">
          {/* Call request */}
          <div className="card p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy">
              <Phone className="h-4 w-4 text-emerald-500" /> Request a call back
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone number" disabled={!isOpen} />
              <select className="input" value={slot} onChange={(e) => setSlot(e.target.value)} aria-label="Call slot" disabled={!isOpen}>
                <option>Within 15 minutes</option>
                <option>Today, 4–6 PM</option>
                <option>Tomorrow, 10 AM–12 PM</option>
              </select>
            </div>
            <Button className="mt-2 w-full" variant="outline" icon={Headphones} loading={busy === 'call'} disabled={!isOpen} onClick={() => act('call', 'call', { phone, slot }, 'Call back scheduled')}>
              Request Call
            </Button>
            {c.callRequests.length > 0 && (
              <ul className="mt-2 space-y-1 text-[11px] text-slate-500">
                {c.callRequests.map((r) => (
                  <li key={r.id || r.at} className="flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {r.phone} · {r.slot} · <span className="font-semibold text-emerald-600">{r.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Stage-specific panel */}
          {c.status === 'FREE_CONSULTATION' && (
            <div className="card p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-navy">Step 1 — Free steps to try first</div>
                <Badge color="emerald">Fee: ₹0</Badge>
              </div>
              <div className="mt-3 space-y-2">
                {c.steps.map((s) => (
                  <div key={s.id} className={`rounded-xl border p-3 ${s.done ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200'}`}>
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        className="mt-0.5"
                        aria-label={`Mark ${s.label} ${s.done ? 'not done' : 'done'}`}
                        onClick={() => act(`step-${s.id}`, 'steps', { stepId: s.id, done: !s.done })}
                      >
                        {s.done ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : <Circle className="h-5 w-5 text-slate-300 hover:text-emerald-400" />}
                      </button>
                      <div className="flex-1 text-sm text-slate-700">{s.label}</div>
                      <button type="button" className="text-slate-400 hover:text-navy" title="Copy script / template" onClick={() => copy(tpl[s.id] || s.label)}>
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <Button className="mt-3 w-full" variant="amber" icon={AlertTriangle} disabled={!allDone} loading={busy === 'tried'} onClick={() => act('tried', 'free-steps-tried', undefined, 'Consultant has proposed a paid action')}>
                I tried these steps — buyer still hasn't paid
              </Button>
              {!allDone && <div className="mt-1 text-center text-[11px] text-slate-400">Tick all three steps to continue</div>}
            </div>
          )}

          {(c.status === 'QUOTE_SENT' || c.status === 'AWAITING_PAYMENT') && c.quote && (
            <div className="card p-4">
              <div className="text-sm font-semibold text-navy">Step 2 — Paid action quote</div>
              <div className="mt-3 space-y-2">
                {meta.consultPackages.map((p) => {
                  const selected = c.quote.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => !selected && act(`pkg-${p.id}`, 'select-package', { packageId: p.id })}
                      className={`w-full rounded-xl border p-3 text-left transition ${selected ? 'border-violet-400 bg-violet-50 ring-2 ring-violet-200' : 'border-slate-200 hover:bg-slate-50'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                          <Gavel className="h-4 w-4 text-violet-500" /> {p.title}
                        </span>
                        <Money value={p.fee} className="font-extrabold text-navy" />
                      </div>
                      <div className="mt-1 text-xs text-slate-500">{p.description}</div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                This action carries a fee of <b className="tabular-nums">{formatINR(c.quote.fee)}</b>. Are you okay with this fee before we start the process?
              </div>
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" icon={IndianRupee} loading={busy === 'pay'} onClick={agreeAndPay}>
                  Yes, I Agree — Pay {formatINR(c.quote.fee)}
                </Button>
                <Button variant="outline" loading={busy === 'decline'} onClick={() => act('decline', 'decline', undefined, 'No problem — nothing has been charged')}>
                  Not now
                </Button>
              </div>
              {c.status === 'AWAITING_PAYMENT' && <div className="mt-2 text-[11px] text-slate-500">Consent recorded {formatDateTime(c.consentAt)} · awaiting Razorpay payment.</div>}
            </div>
          )}

          {c.status === 'PROCESS_STARTED' && (
            <div className="card p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-navy">Step 3 — Recovery in progress</div>
                <Badge color="violet">
                  <ShieldCheck className="h-3 w-3" /> Paid {formatINR(c.quote?.fee)}
                </Badge>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {c.quote?.title} · Payment {c.paymentId} · {formatDate(c.paidAt)}
              </div>
              <ol className="relative mt-4 space-y-4 border-l-2 border-slate-200 pl-5">
                {c.timeline.map((t, i) => (
                  <li key={i} className="relative">
                    <span className={`absolute -left-[27px] top-0.5 h-3.5 w-3.5 rounded-full ring-4 ring-white ${t.state === 'done' ? 'bg-emerald-500' : t.state === 'active' ? 'animate-pulse bg-amber-500' : 'bg-slate-300'}`} />
                    <div className={`text-sm ${t.state === 'pending' ? 'text-slate-500' : 'font-semibold text-navy'}`}>{t.label}</div>
                    <div className="text-[11px] text-slate-400">
                      {t.state === 'done' ? 'Completed' : t.state === 'active' ? 'In progress' : 'Planned'} · {formatDate(t.at)}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {c.status === 'CLOSED' && (
            <div className="card p-4 text-sm text-slate-600">
              <CheckCircle2 className="mb-1 h-5 w-5 text-emerald-500" /> This consultation is closed because the invoice was settled. No fee was charged.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RecoveryDesk() {
  const ctx = useApp();
  const { data, user, consultId, setConsultId, openPO } = ctx;
  const consultations = data.consultations || [];
  const eligible = data.pos.filter((p) => p.sellerId === user.id && p.isLate && !p.consultationId);
  const current = consultations.find((c) => c.id === consultId) || consultations[0];
  const [requesting, setRequesting] = useState(null);

  async function start(po, channel) {
    setRequesting(po.id + channel);
    await requestConsultation(ctx, po, channel);
    setRequesting(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-navy">
          <Scale className="h-6 w-6 text-violet-500" /> Recovery Desk
        </h1>
        <p className="max-w-3xl text-sm text-slate-500">
          Stuck with an overdue or defaulted invoice? A recovery specialist first suggests <b>free</b> steps. A paid action is proposed only if those fail, and nothing starts until you explicitly agree to the fee and pay via Razorpay.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <div className="space-y-4">
          <div className="card p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Your recovery files</div>
            {consultations.length === 0 ? (
              <div className="text-xs text-slate-400">No consultations yet.</div>
            ) : (
              <div className="space-y-2">
                {consultations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setConsultId(c.id)}
                    className={`w-full rounded-xl border px-3 py-2 text-left transition ${current?.id === c.id ? 'border-violet-400 bg-violet-50' : 'border-slate-200 hover:bg-slate-50'}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-navy">{c.poNumber}</span>
                      <StatusPill status={c.status} />
                    </div>
                    <div className="text-xs text-slate-500">
                      {c.buyerName} · <Money value={c.amount} />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Late invoices eligible</div>
            {eligible.length === 0 ? (
              <div className="text-xs text-slate-400">No overdue or defaulted receivables without a recovery file.</div>
            ) : (
              <div className="space-y-2">
                {eligible.map((po) => (
                  <div key={po.id} className="rounded-xl border border-rose-200 bg-rose-50/40 p-3">
                    <div className="flex items-center justify-between">
                      <button type="button" className="text-sm font-bold text-navy hover:underline" onClick={() => openPO(po.id)}>
                        {po.poNumber}
                      </button>
                      <StatusPill status={po.status} />
                    </div>
                    <div className="text-xs text-slate-500">
                      {po.buyerName} · <Money value={po.outstanding} /> · {po.daysOverdue}d late
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Button size="xs" variant="violet" icon={MessageSquare} loading={requesting === po.id + 'TEXT'} onClick={() => start(po, 'TEXT')}>
                        Text
                      </Button>
                      <Button size="xs" variant="outline" icon={Phone} loading={requesting === po.id + 'CALL'} onClick={() => start(po, 'CALL')}>
                        Call me
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div>
          {current ? (
            <Workspace key={current.id} c={current} />
          ) : (
            <div className="card p-5">
              <EmptyState icon={Scale} title="No recovery consultation open">
                {eligible.length > 0 ? 'Pick a late invoice on the left and click "Text" or "Call me" to start a free consultation.' : 'When a buyer pays late, open a free consultation from the invoice or from here.'}
              </EmptyState>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
