import { post } from './api.js';

export async function collectPayment(ctx, po) {
  const r = await ctx.run(
    () => post(`/pos/${po.id}/collect`),
    (res) => `Payment request sent to ${po.buyerName} for ₹${Number(res.amount).toLocaleString('en-IN')} — checkout link copied`
  );
  if (r?.payLink) navigator.clipboard?.writeText(r.payLink).catch(() => {});
  return r;
}

export const markOverdue = (ctx, po) =>
  ctx.run(() => post(`/pos/${po.id}/mark-overdue`), (r) => `${po.poNumber} is now ${r.po.status === 'DEFAULTED' ? 'DEFAULTED' : 'OVERDUE'} (demo helper)`);

export async function requestConsultation(ctx, po, channel = 'TEXT') {
  if (po.consultationId) {
    ctx.openConsult(po.consultationId);
    return;
  }
  const r = await ctx.run(() => post('/consultants/request', { poId: po.id, channel }), 'Free recovery consultation opened — the specialist has replied');
  if (r?.consultation) ctx.openConsult(r.consultation.id);
}

export const payFull = (ctx, po) => ctx.pay({ purpose: 'PO_CREDIT', refId: po.id });
export const payAdvance = (ctx, po) => ctx.pay({ purpose: 'PO_ADVANCE', refId: po.id });
