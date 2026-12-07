// End-to-end API smoke test: boots the server on a random port and walks through every core flow.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}/api`;
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: String(PORT), RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
});

const tokens = {};
async function call(method, path, body, user) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${tokens[user]}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
const ok = async (...args) => {
  const r = await call(...args);
  if (r.status >= 400) throw new Error(`${args[0]} ${args[1]} → ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
};
async function pay(user, body) {
  const order = await ok('POST', '/payments/create-order', body, user);
  assert.equal(order.mode, 'simulator');
  return ok('POST', '/payments/verify', { orderId: order.orderId, paymentId: 'pay_SIMtest', signature: 'sim' }, user);
}
const step = (name) => console.log(`  ✓ ${name}`);

async function waitForServer() {
  for (let i = 0; i < 300; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

try {
  await waitForServer();
  for (const u of ['aarav_textiles', 'bharath_fabrics', 'charu_garments', 'deepak_traders']) {
    tokens[u] = (await ok('POST', '/login', { username: u, password: 'Pass@1234' })).token;
  }
  assert.equal((await call('POST', '/login', { username: 'aarav_textiles', password: 'x' })).status, 401);
  step('login for 4 users + bad password rejected');

  let s = await ok('GET', '/state', null, 'aarav_textiles');
  const byNo = (n) => s.pos.find((p) => p.poNumber === n);
  assert.equal(byNo('PO-101').dueInDays, 10);
  assert.equal(byNo('PO-102').dueInDays, 15);
  assert.equal(byNo('PO-103').status, 'PENDING_OTP');
  assert.equal(byNo('PO-104').status, 'DEFAULTED');
  assert.equal(byNo('PO-104').daysOverdue, 18);
  assert.equal(s.overlaps.length, 1);
  assert.equal(s.overlaps[0].overlapDays, 5);
  assert.equal(s.loans.filter((l) => l.status === 'ACTIVE').length, 1);
  console.log('    KPIs:', JSON.stringify(s.kpis));
  step('seed scenario: PO-101 due 10d, PO-102 due 15d, 5-day overlap, PO-104 defaulted 18d, 1 active loan');

  // OTP verification
  assert.equal((await call('POST', '/pos/po_103/verify-otp', { otp: '1234' }, 'aarav_textiles')).status, 400);
  assert.equal((await call('POST', '/pos/po_103/verify-otp', { otp: '0000' }, 'charu_garments')).status, 403);
  let r = await ok('POST', '/pos/po_103/verify-otp', { otp: '0000' }, 'aarav_textiles');
  assert.equal(r.po.status, 'ACTIVE_CREDIT');
  assert.equal(r.po.dueInDays, 30);
  r = await pay('aarav_textiles', { purpose: 'PO_ADVANCE', refId: 'po_103' });
  assert.equal(r.po.status, 'ADVANCE_PAID');
  assert.equal(r.po.outstanding, 90000);
  step('PO-103 OTP 0000 verified, part-advance ₹30,000 paid → ADVANCE_PAID');

  // Create a PO with photos
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  r = await ok('POST', '/pos', { buyerId: 'u_deepak', description: 'Cotton Bedsheets', quantity: 100, unit: 'pcs', unitPrice: 500, advancePercent: 20, creditPeriodDays: 15, billPhotos: [{ name: 'a.png', dataUrl: tinyPng }] }, 'bharath_fabrics');
  assert.equal(r.po.poNumber, 'PO-105');
  assert.equal(r.po.advanceAmount, 10000);
  assert.equal(r.po.creditAmount, 40000);
  assert.equal(r.po.billPhotoCount, 1);
  assert.equal((await call('POST', '/pos', { buyerId: 'u_deepak', description: 'Too big', quantity: 1, unitPrice: 9000000, advancePercent: 0, creditPeriodDays: 30 }, 'bharath_fabrics')).status, 400);
  step('PO-105 created with photo; credit-limit guard rejects oversized PO');

  // Overlap finance needs Bharath's approval of the discount first
  s = await ok('GET', '/state', null, 'aarav_textiles');
  const ov = s.overlaps.find((o) => o.payable.poNumber === 'PO-101');
  const finance = (pct) => call('POST', '/overlaps/finance', { payablePoId: ov.payable.poId, receivablePoId: ov.receivable.poId, discountPercent: pct, lenderId: 'kaveri' }, 'aarav_textiles');
  assert.equal((await finance(0.75)).status, 409);
  assert.equal((await call('POST', '/pos/po_101/discount-offer', { discountPercent: 1.5, context: 'OVERLAP_BRIDGE' }, 'aarav_textiles')).status, 400);
  await ok('POST', '/pos/po_101/discount-offer', { discountPercent: 0.75, context: 'OVERLAP_BRIDGE' }, 'aarav_textiles');
  assert.equal((await finance(0.75)).status, 409);
  assert.equal((await call('POST', '/pos/po_101/discount-offer/respond', { decision: 'ACCEPT' }, 'aarav_textiles')).status, 403);
  s = await ok('GET', '/state', null, 'bharath_fabrics');
  assert.ok(s.notifications.some((n) => n.type === 'DISCOUNT_OFFER' && n.poId === 'po_101'));
  r = await ok('POST', '/pos/po_101/discount-offer/respond', { decision: 'ACCEPT' }, 'bharath_fabrics');
  assert.equal(r.po.agreedDiscountPercent, 0.75);
  assert.equal((await finance(1)).status, 409);
  r = (await finance(0.75)).data;
  assert.equal(r.loan.fee, 1200);
  assert.equal(r.loan.disbursedAmount, 158800);
  assert.equal(r.loan.dueInDays, 15);
  assert.equal(r.po.status, 'SETTLED_VIA_NBFC');
  const bridgeLoanId = r.loan.id;
  step('Overlap bridge: blocked until Bharath approves 0.75% → NBFC pays ₹1,58,800, loan due in 15 days');

  // Discount request: buyer can't pay discounted without approval; decline → re-request → approve → pay
  assert.equal((await call('POST', '/payments/create-order', { purpose: 'PO_DISCOUNT', refId: 'po_102', discountPercent: 2 }, 'charu_garments')).status, 409);
  await ok('POST', '/pos/po_102/discount-offer', { discountPercent: 3 }, 'charu_garments');
  r = await ok('POST', '/pos/po_102/discount-offer/respond', { decision: 'REJECT' }, 'aarav_textiles');
  assert.equal(r.po.discountOffer.status, 'REJECTED');
  assert.equal((await call('POST', '/pos/po_102/nbfc-micro-loan', { discountPercent: 3 }, 'charu_garments')).status, 409);
  await ok('POST', '/pos/po_102/discount-offer', { discountPercent: 2 }, 'charu_garments');
  await ok('POST', '/pos/po_102/discount-offer/respond', { decision: 'ACCEPT' }, 'aarav_textiles');
  r = await pay('charu_garments', { purpose: 'PO_DISCOUNT', refId: 'po_102', discountPercent: 2 });
  assert.equal(r.po.status, 'SETTLED');
  assert.equal(r.po.settlement.paidAmount, 196000);
  s = await ok('GET', '/state', null, 'aarav_textiles');
  assert.equal(s.loans.find((l) => l.id === bridgeLoanId).status, 'REPAID');
  step('PO-102: 3% request declined, 2% approved → settled via Razorpay → bridge loan auto-swept');

  // Recovery micro-loan on defaulted PO-104 (but first consultant workflow on a fresh overdue PO)
  r = await ok('POST', '/consultants/request', { poId: 'po_104', channel: 'TEXT' }, 'aarav_textiles');
  const cid = r.consultation.id;
  assert.equal(r.consultation.status, 'FREE_CONSULTATION');
  await ok('POST', `/consultants/${cid}/message`, { text: 'what about gst rules?' }, 'aarav_textiles');
  await ok('POST', `/consultants/${cid}/call`, { phone: '+91 98430 11223', slot: 'Today 4–5 PM' }, 'aarav_textiles');
  assert.equal((await call('POST', `/consultants/${cid}/free-steps-tried`, {}, 'aarav_textiles')).status, 400);
  for (const id of ['call', 'reminder', 'warning']) await ok('POST', `/consultants/${cid}/steps`, { stepId: id, done: true }, 'aarav_textiles');
  r = await ok('POST', `/consultants/${cid}/free-steps-tried`, {}, 'aarav_textiles');
  assert.equal(r.consultation.status, 'QUOTE_SENT');
  assert.match(r.consultation.messages.at(-1).text, /fee of ₹1,499\. Are you okay with this fee/);
  assert.equal((await call('POST', '/payments/create-order', { purpose: 'CONSULT_FEE', refId: cid }, 'aarav_textiles')).status, 409);
  await ok('POST', `/consultants/${cid}/consent`, {}, 'aarav_textiles');
  r = await pay('aarav_textiles', { purpose: 'CONSULT_FEE', refId: cid });
  assert.equal(r.consultation.status, 'PROCESS_STARTED');
  assert.equal(r.amount, 1499);
  step('Consultant: free steps → ₹1,499 quote → consent → Razorpay → PROCESS_STARTED');

  assert.equal((await call('POST', '/pos/po_104/nbfc-micro-loan', { discountPercent: 6, lenderId: 'deccan' }, 'deepak_traders')).status, 409);
  await ok('POST', '/pos/po_104/discount-offer', { discountPercent: 6 }, 'aarav_textiles');
  await ok('POST', '/pos/po_104/discount-offer/respond', { decision: 'ACCEPT' }, 'deepak_traders');
  r = await ok('POST', '/pos/po_104/nbfc-micro-loan', { discountPercent: 6, lenderId: 'deccan' }, 'deepak_traders');
  assert.equal(r.loan.type, 'RECOVERY_MICRO_LOAN');
  assert.equal(r.loan.fee, 9000);
  assert.equal(r.loan.disbursedAmount, 141000);
  assert.equal(r.po.status, 'SETTLED_VIA_NBFC');
  r = await pay('deepak_traders', { purpose: 'LOAN_REPAY', refId: r.loan.id });
  assert.equal(r.loan.status, 'REPAID');
  step('Deepak: accepts Aarav\'s 6% recovery offer → Recovery Micro-Loan → seller gets ₹1,41,000; loan repaid via Razorpay');

  // Collect payment, mark overdue, day-forward, partial payment
  r = await ok('POST', '/pos/po_103/collect', {}, 'charu_garments');
  assert.match(r.payLink, /\?pay=po_103/);
  r = await ok('POST', '/pos/po_103/mark-overdue', {}, 'charu_garments');
  assert.equal(r.po.status, 'OVERDUE');
  r = await ok('POST', '/pos/po_103/mark-overdue', {}, 'charu_garments');
  assert.equal(r.po.status, 'DEFAULTED');
  r = await pay('aarav_textiles', { purpose: 'PO_CREDIT', refId: 'po_103', amount: 40000 });
  assert.equal(r.po.outstanding, 50000);
  r = await pay('aarav_textiles', { purpose: 'PO_CREDIT', refId: 'po_103' });
  assert.equal(r.po.status, 'SETTLED');
  await ok('POST', '/demo/advance-day', { days: 1 }, 'aarav_textiles');
  s = await ok('GET', '/state', null, 'aarav_textiles');
  assert.equal(s.meta.clockOffsetDays, 1);
  step('Collect payment link, Mark Overdue → Defaulted, partial + full Pay Now, Simulate 1 Day Forward');

  // Notifications
  s = await ok('GET', '/state', null, 'bharath_fabrics');
  assert.ok(s.notifications.some((n) => n.type === 'NBFC_PAYOUT'));
  await ok('POST', '/notifications/read-all', {}, 'bharath_fabrics');
  s = await ok('GET', '/state', null, 'bharath_fabrics');
  assert.equal(s.notifications.filter((n) => !n.read).length, 0);
  step('Notifications generated & mark-all-read');

  // Reset
  await ok('POST', '/reset-demo');
  s = await ok('GET', '/state', null, 'aarav_textiles');
  assert.equal(s.pos.find((p) => p.poNumber === 'PO-103').status, 'PENDING_OTP');
  assert.equal(s.overlaps.length, 1);
  assert.equal((await call('GET', '/state')).status, 401);
  assert.equal((await call('GET', '/nope', null, 'aarav_textiles')).status, 404);
  step('Reset demo restores seed; auth + 404 handling');

  console.log('\nAll smoke tests passed ✅');
  process.exitCode = 0;
} catch (err) {
  console.error('\nSmoke test FAILED ❌\n', err);
  process.exitCode = 1;
} finally {
  server.kill();
}
