import { useState } from 'react';
import { Send, Check, X, Hourglass, CheckCircle2, XCircle, Undo2 } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { post } from '../lib/api.js';
import { formatINR, formatDate } from '../lib/format.js';
import { Button } from './ui.jsx';

/** A discount is usable only after one party proposes it and the other approves it. */
export const isDiscountLocked = (offer) => offer && (offer.status === 'PENDING' || offer.status === 'ACCEPTED');

export default function DiscountAgreement({ poId, poNumber, offer, otherName, pct, net, isSeller, context = 'SETTLEMENT' }) {
  const { user, run } = useApp();
  const [busy, setBusy] = useState(null);
  const mine = offer?.byUserId === user.id;
  const verb = offer?.proposedByRole === 'SELLER' ? 'offered' : 'requested';

  async function act(key, fn, msg) {
    setBusy(key);
    await run(fn, msg);
    setBusy(null);
  }
  const propose = () =>
    act('propose', () => post(`/pos/${poId}/discount-offer`, { discountPercent: pct, context }), `${pct}% discount ${isSeller ? 'offered to' : 'requested from'} ${otherName} — waiting for approval`);
  const respond = (decision) =>
    act(decision, () => post(`/pos/${poId}/discount-offer/respond`, { decision }), `${decision === 'ACCEPT' ? 'Approved' : 'Declined'} the ${offer.percent}% discount on ${poNumber}`);
  const withdraw = () => act('withdraw', () => post(`/pos/${poId}/discount-offer/withdraw`), `Discount proposal on ${poNumber} withdrawn`);

  if (offer?.status === 'ACCEPTED') {
    return (
      <div className="flex items-start gap-2 rounded-lg bg-emerald-100/80 px-3 py-2 text-xs text-emerald-900" data-testid="discount-agreed">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <b>{offer.percent}% discount agreed</b> by both parties ({mine ? `${otherName} approved` : 'you approved'} on {formatDate(offer.respondedAt)}) → settle for <b className="tabular-nums">{formatINR(offer.net)}</b>.
        </span>
      </div>
    );
  }

  if (offer?.status === 'PENDING' && mine) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-100/80 px-3 py-2 text-xs text-amber-900">
        <Hourglass className="h-4 w-4 shrink-0" />
        <span className="flex-1">
          You {verb} a <b>{offer.percent}%</b> discount ({formatINR(offer.net)}). <b>Waiting for {otherName} to approve</b> — settlement options unlock once approved.
        </span>
        <Button size="xs" variant="outline" icon={Undo2} loading={busy === 'withdraw'} onClick={withdraw}>
          Withdraw
        </Button>
      </div>
    );
  }

  if (offer?.status === 'PENDING') {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <div>
          <b>{otherName}</b> {verb} a <b>{offer.percent}%</b> discount on {formatDate(offer.at)}: settle <span className="tabular-nums">{formatINR(offer.base)}</span> for{' '}
          <b className="tabular-nums">{formatINR(offer.net)}</b> ({formatINR(offer.discountAmount)} off){offer.context === 'OVERLAP_BRIDGE' ? ', paid today by a partner NBFC (Cashflow Overlap Bridge)' : ''}.
        </div>
        <div className="mt-2 flex gap-2">
          <Button size="sm" icon={Check} loading={busy === 'ACCEPT'} onClick={() => respond('ACCEPT')}>
            Approve {offer.percent}%
          </Button>
          <Button size="sm" variant="outline" icon={X} loading={busy === 'REJECT'} onClick={() => respond('REJECT')}>
            Decline
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {offer?.status === 'REJECTED' && (
        <div className="flex items-start gap-2 rounded-lg bg-rose-100/70 px-3 py-2 text-xs text-rose-900">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {mine ? `${otherName} declined your` : 'You declined the'} {offer.percent}% discount. {mine ? 'Try a different %, or settle the full amount.' : ''}
          </span>
        </div>
      )}
      <Button variant="amber" className="w-full" icon={Send} loading={busy === 'propose'} onClick={propose}>
        {isSeller ? `Offer ${pct}% Discount to ${otherName}` : `Request ${pct}% Discount from ${otherName}`}
      </Button>
      <p className="text-[11px] text-slate-500">
        {isSeller ? `${otherName} must accept before settling for ${formatINR(net)}.` : `${otherName} must approve before you can settle for ${formatINR(net)}.`}
      </p>
    </div>
  );
}
