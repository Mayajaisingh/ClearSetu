import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Razorpay from 'razorpay';
import {
  db,
  resetStore,
  round2,
  nowIso,
  nowMs,
  startOfDay,
  daysUntil,
  dueDateFromToday,
  nextId,
  getUser,
  getPO,
  getLoan,
  getLender,
  publicUser,
  notify,
  addTimeline,
  outstanding,
  decoratePO,
  decorateLoan,
  refreshStatuses,
  findOverlaps,
  computeKpis,
  fmt,
  DAY_MS,
  DEMO_OTP,
  CREDIT_PERIODS,
  OPEN_STATUSES,
  LATE_STATUSES,
  CURRENT_STATUSES,
  DEFAULT_AFTER_DAYS,
  LENDERS,
  CONSULTANT,
  CONSULT_PACKAGES,
  FREE_STEPS,
} from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'clearsetu-demo-session-secret';
const RZP_KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const RZP_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const razorpay = RZP_KEY_ID && RZP_KEY_SECRET ? new Razorpay({ key_id: RZP_KEY_ID, key_secret: RZP_KEY_SECRET }) : null;

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};
const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Stateless signed tokens so sessions survive server restarts on Render.
const sign = (userId) => `${userId}.${crypto.createHmac('sha256', SESSION_SECRET).update(userId).digest('hex').slice(0, 32)}`;
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const idx = token.lastIndexOf('.');
  if (idx < 1) return null;
  const userId = token.slice(0, idx);
  const expected = sign(userId);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return getUser(userId) || null;
}

function auth(req, _res, next) {
  const header = req.headers.authorization || '';
  const user = verifyToken(header.startsWith('Bearer ') ? header.slice(7) : null);
  if (!user) return next(new HttpError(401, 'Please log in to continue'));
  req.user = user;
  next();
}

const toNumber = (v, label) => {
  const n = Number(v);
  if (!Number.isFinite(n)) fail(400, `${label} must be a number`);
  return n;
};

function requirePO(id, user) {
  const po = getPO(id);
  if (!po) fail(404, 'Purchase order not found');
  if (user && po.sellerId !== user.id && po.buyerId !== user.id) fail(403, 'You are not a party to this purchase order');
  return po;
}

function requireDiscount(v, min = 0.5, max = 10) {
  const pct = toNumber(v, 'Discount %');
  if (pct < min || pct > max) fail(400, `Discount must be between ${min}% and ${max}%`);
  return round2(pct);
}

function pickLender(lenderId, fallback = 'shakti') {
  const lender = getLender(lenderId || fallback);
  if (!lender) fail(400, 'Unknown NBFC partner');
  return lender;
}

/**
 * Discounts are a two-party agreement: the % must be proposed by one side and accepted by the other
 * before any discounted settlement (Razorpay, NBFC micro-loan or overlap bridge) can use it.
 */
function requireAgreedDiscount(po, requestedPct) {
  const o = po.discountOffer;
  if (!o || o.status !== 'ACCEPTED') {
    const seller = getUser(po.sellerId).businessName;
    if (o?.status === 'PENDING') fail(409, `The ${o.percent}% discount on ${po.poNumber} is still waiting for ${getUser(o.byUserId === po.sellerId ? po.buyerId : po.sellerId).businessName} to approve it`);
    fail(409, `No discount has been agreed on ${po.poNumber}. Request one and wait for ${seller} to approve it first.`);
  }
  if (requestedPct != null && round2(Number(requestedPct)) !== o.percent) fail(409, `The agreed discount on ${po.poNumber} is ${o.percent}%, not ${requestedPct}%`);
  return o.percent;
}

/** Side-effects when a PO stops being open (settled by any route). */
function onPOClosed(po, reasonText) {
  const s = db();
  // Auto-sweep overlap bridge loans that were waiting on this receivable.
  for (const loan of s.loans) {
    if (loan.linkedReceivablePoId === po.id && loan.status !== 'REPAID') {
      loan.status = 'REPAID';
      loan.repaidAt = nowIso();
      loan.repaidVia = 'AUTO_SWEEP';
      notify(loan.borrowerId, {
        type: 'LOAN',
        title: `Bridge loan ${loan.loanNumber} auto-repaid`,
        message: `${po.poNumber} was settled, so ${fmt(loan.principal)} was auto-swept to ${loan.lenderName}. Your overlap bridge is closed.`,
        action: { type: 'OPEN_LOANS' },
      });
    }
  }
  for (const c of s.consultations) {
    if (c.poId === po.id && c.status !== 'CLOSED') {
      c.messages.push({ id: nextId('msg'), from: 'consultant', text: `Good news — ${po.poNumber} has been settled (${reasonText}). I've closed the recovery file. No further action or fee is needed from your side. 🙏`, at: nowIso() });
      if (c.status !== 'PROCESS_STARTED') c.status = 'CLOSED';
      c.resolvedAt = nowIso();
    }
  }
}

function createLoan({ type, borrowerId, payeeId, lender, po, principal, discountPercent, dueDate, linkedReceivablePoId = null, tenureDays }) {
  const s = db();
  s.loanSeq += 1;
  const fee = round2((principal * discountPercent) / 100);
  const loan = {
    id: nextId('loan'),
    loanNumber: `LN-${s.loanSeq}`,
    type,
    borrowerId,
    payeeId,
    lenderId: lender.id,
    lenderName: lender.name,
    poId: po.id,
    poNumber: po.poNumber,
    linkedReceivablePoId,
    discountPercent,
    principal: round2(principal),
    fee,
    disbursedAmount: round2(principal - fee),
    tenureDays,
    createdAt: nowIso(),
    dueDate,
    status: 'ACTIVE',
    repaidAt: null,
    repaidVia: null,
  };
  s.loans.unshift(loan);
  return loan;
}

function buildState(user) {
  const s = db();
  const pos = s.pos
    .filter((p) => p.sellerId === user.id || p.buyerId === user.id)
    .map((p) => decoratePO(p))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    user: publicUser(user),
    users: s.users.map(publicUser),
    pos,
    loans: s.loans.filter((l) => l.borrowerId === user.id || l.payeeId === user.id).map(decorateLoan),
    overlaps: findOverlaps(user.id),
    notifications: s.notifications.filter((n) => n.userId === user.id).slice(0, 100),
    consultations: s.consultations.filter((c) => c.requesterId === user.id),
    kpis: computeKpis(user.id),
    meta: buildMeta(),
  };
}

function buildMeta() {
  const s = db();
  return {
    lenders: LENDERS,
    consultant: CONSULTANT,
    consultPackages: CONSULT_PACKAGES,
    freeSteps: FREE_STEPS,
    creditPeriods: CREDIT_PERIODS,
    defaultAfterDays: DEFAULT_AFTER_DAYS,
    demoOtp: DEMO_OTP,
    paymentMode: razorpay ? 'razorpay' : 'simulator',
    razorpayKeyId: razorpay ? RZP_KEY_ID : null,
    demoNow: nowIso(),
    clockOffsetDays: s.clockOffsetDays,
  };
}

// Refresh time-based statuses before every API call.
app.use('/api', (_req, _res, next) => {
  refreshStatuses();
  next();
});

// ---------------------------------------------------------------------------
// Public routes
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'clearsetu', time: new Date().toISOString() }));

app.get('/api/meta', (_req, res) => res.json(buildMeta()));

app.post(
  '/api/login',
  route((req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) fail(400, 'Username and password are required');
    const user = db().users.find((u) => u.username === String(username).trim().toLowerCase());
    if (!user || user.password !== password) fail(401, 'Invalid username or password');
    res.json({ token: sign(user.id), user: publicUser(user) });
  })
);

app.post(
  '/api/reset-demo',
  route((_req, res) => {
    resetStore();
    res.json({ ok: true, message: 'Demo data restored to the initial seed', seededAt: db().seededAt });
  })
);

// ---------------------------------------------------------------------------
// Authenticated routes
// ---------------------------------------------------------------------------
const api = express.Router();
api.use(auth);

api.get('/me', (req, res) => res.json({ user: publicUser(req.user) }));
api.get('/state', (req, res) => res.json(buildState(req.user)));
api.get('/users', (_req, res) => res.json({ users: db().users.map(publicUser) }));

api.post(
  '/demo/advance-day',
  route((req, res) => {
    const days = Math.min(30, Math.max(1, Math.floor(Number(req.body?.days) || 1)));
    db().clockOffsetDays += days;
    refreshStatuses();
    res.json({ ok: true, clockOffsetDays: db().clockOffsetDays, demoNow: nowIso() });
  })
);

// ----- Purchase orders -----------------------------------------------------
api.get('/pos', (req, res) => {
  const pos = db()
    .pos.filter((p) => p.sellerId === req.user.id || p.buyerId === req.user.id)
    .map((p) => decoratePO(p));
  res.json({ pos });
});

api.get(
  '/pos/:id',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    res.json({ po: decoratePO(po, { includePhotos: true }) });
  })
);

api.post(
  '/pos',
  route((req, res) => {
    const s = db();
    const b = req.body || {};
    const seller = req.user;
    const buyer = getUser(b.buyerId);
    if (!buyer) fail(400, 'Please select a valid buyer');
    if (buyer.id === seller.id) fail(400, 'You cannot raise a purchase order on yourself');
    const description = String(b.description || '').trim();
    if (description.length < 3 || description.length > 200) fail(400, 'Item description must be 3–200 characters');
    const quantity = toNumber(b.quantity, 'Quantity');
    const unitPrice = toNumber(b.unitPrice, 'Unit price');
    if (quantity <= 0 || unitPrice <= 0) fail(400, 'Quantity and unit price must be greater than zero');
    const totalAmount = round2(quantity * unitPrice);
    if (totalAmount < 1000) fail(400, 'Minimum PO value is ₹1,000');
    if (totalAmount > 10_000_000) fail(400, 'Maximum PO value for this MVP is ₹1,00,00,000');
    const advancePercent = toNumber(b.advancePercent ?? 0, 'Advance %');
    if (advancePercent < 0 || advancePercent > 80) fail(400, 'Advance must be between 0% and 80%');
    const creditPeriodDays = Number(b.creditPeriodDays);
    if (!CREDIT_PERIODS.includes(creditPeriodDays)) fail(400, `Credit period must be one of ${CREDIT_PERIODS.join(', ')} days`);
    const photos = Array.isArray(b.billPhotos) ? b.billPhotos : [];
    if (photos.length > 6) fail(400, 'You can attach up to 6 bill / goods photos');
    const billPhotos = photos.map((p, i) => {
      const dataUrl = String(p?.dataUrl || '');
      if (!dataUrl.startsWith('data:image/')) fail(400, 'Bill photos must be image files');
      if (dataUrl.length > 4_000_000) fail(400, 'Each photo must be under ~3 MB');
      return { id: nextId('img'), name: String(p?.name || `photo-${i + 1}`).slice(0, 80), dataUrl };
    });

    const advanceAmount = round2((totalAmount * advancePercent) / 100);
    const creditAmount = round2(totalAmount - advanceAmount);
    const buyerExposure = s.pos
      .filter((p) => p.buyerId === buyer.id && (OPEN_STATUSES.includes(p.status) || p.status === 'PENDING_OTP'))
      .reduce((sum, p) => sum + (p.status === 'PENDING_OTP' ? p.creditAmount : outstanding(p)), 0);
    if (buyerExposure + creditAmount > buyer.creditLimit) {
      fail(400, `This exceeds the available trade-credit limit of ${buyer.businessName} (${fmt(Math.max(0, buyer.creditLimit - buyerExposure))} available)`);
    }

    s.poSeq += 1;
    const po = {
      id: nextId('po'),
      poNumber: `PO-${s.poSeq}`,
      sellerId: seller.id,
      buyerId: buyer.id,
      description,
      quantity,
      unit: String(b.unit || 'units').slice(0, 20),
      unitPrice,
      hsn: String(b.hsn || '').slice(0, 10),
      totalAmount,
      advancePercent: round2(advancePercent),
      advanceAmount,
      advancePaid: 0,
      creditAmount,
      creditPaid: 0,
      creditPeriodDays,
      status: 'PENDING_OTP',
      statusBeforeLate: null,
      createdAt: nowIso(),
      verifiedAt: null,
      dueDate: null,
      billPhotos,
      discountOffer: null,
      settlement: null,
      payments: [],
      timeline: [],
    };
    addTimeline(po, `Purchase order created by ${seller.businessName} and sent to ${buyer.businessName} for OTP verification`);
    s.pos.push(po);
    notify(buyer.id, {
      type: 'PO_RECEIVED',
      title: `New ${po.poNumber} from ${seller.businessName}`,
      message: `${description} · ${fmt(totalAmount)} (${po.advancePercent}% advance ${fmt(advanceAmount)}, ${fmt(creditAmount)} on ${creditPeriodDays}-day credit). Inspect bill photos and verify with OTP ${DEMO_OTP}.`,
      poId: po.id,
      action: { type: 'OPEN_PO', poId: po.id },
    });
    notify(seller.id, {
      type: 'PO_SENT',
      title: `${po.poNumber} sent to ${buyer.businessName}`,
      message: `Waiting for buyer OTP verification. ${billPhotos.length} bill/goods photo(s) attached.`,
      poId: po.id,
    });
    res.status(201).json({ po: decoratePO(po) });
  })
);

api.post(
  '/pos/:id/verify-otp',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    if (po.buyerId !== req.user.id) fail(403, 'Only the buyer can verify this purchase order');
    if (po.status !== 'PENDING_OTP') fail(409, `${po.poNumber} is already verified`);
    const otp = String(req.body?.otp ?? '').trim();
    if (otp !== DEMO_OTP) fail(400, `Incorrect OTP. For this demo the OTP is ${DEMO_OTP}`);
    po.status = 'ACTIVE_CREDIT';
    po.verifiedAt = nowIso();
    po.dueDate = dueDateFromToday(po.creditPeriodDays);
    addTimeline(po, `Buyer ${req.user.businessName} verified goods & PO with OTP — ${po.creditPeriodDays}-day credit started`);
    notify(po.sellerId, {
      type: 'OTP_VERIFIED',
      title: `${po.poNumber} verified by ${req.user.businessName}`,
      message: `OTP verified. ${fmt(po.creditAmount)} trade credit is now active, due in ${po.creditPeriodDays} days.${po.advanceAmount > 0 ? ` Part-advance of ${fmt(po.advanceAmount)} is payable now.` : ''}`,
      poId: po.id,
      action: { type: 'OPEN_PO', poId: po.id },
    });
    notify(req.user.id, {
      type: 'OTP_VERIFIED',
      title: `You verified ${po.poNumber}`,
      message: po.advanceAmount > 0 ? `Pay the part-advance of ${fmt(po.advanceAmount)} now; ${fmt(po.creditAmount)} is due in ${po.creditPeriodDays} days.` : `${fmt(po.creditAmount)} is due in ${po.creditPeriodDays} days.`,
      poId: po.id,
      action: po.advanceAmount > 0 ? { type: 'PAY_ADVANCE', poId: po.id } : { type: 'OPEN_PO', poId: po.id },
    });
    res.json({ po: decoratePO(po) });
  })
);

api.post(
  '/pos/:id/collect',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    if (po.sellerId !== req.user.id) fail(403, 'Only the seller can request payment');
    if (!OPEN_STATUSES.includes(po.status)) fail(409, `${po.poNumber} has no collectible balance`);
    const amt = outstanding(po);
    const origin = `${req.protocol}://${req.get('host')}`;
    const payLink = `${origin}/?pay=${encodeURIComponent(po.id)}`;
    notify(po.buyerId, {
      type: 'PAYMENT_REQUEST',
      title: `Payment request: ${po.poNumber}`,
      message: `${req.user.businessName} requests ${fmt(amt)}. Pay instantly via Razorpay${po.discountOffer?.status === 'ACCEPTED' ? ` or settle at the agreed ${po.discountOffer.percent}% discount` : ''}.`,
      poId: po.id,
      action: { type: 'PAY_PO', poId: po.id, amount: amt },
    });
    addTimeline(po, `Seller sent a payment request for ${fmt(amt)}`);
    res.json({ ok: true, payLink, amount: amt });
  })
);

api.post(
  '/pos/:id/discount-offer',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    if (!OPEN_STATUSES.includes(po.status)) fail(409, `${po.poNumber} is not open for discounting`);
    const isSeller = po.sellerId === req.user.id;
    const context = req.body?.context === 'OVERLAP_BRIDGE' ? 'OVERLAP_BRIDGE' : 'SETTLEMENT';
    if (context === 'OVERLAP_BRIDGE' && isSeller) fail(403, 'Only the buyer can request an overlap bridge discount');
    const pct = context === 'OVERLAP_BRIDGE' ? requireDiscount(req.body?.discountPercent, 0.5, 1.0) : requireDiscount(req.body?.discountPercent);
    const base = outstanding(po);
    const discountAmount = round2((base * pct) / 100);
    const net = round2(base - discountAmount);
    po.discountOffer = { percent: pct, context, byUserId: req.user.id, status: 'PENDING', at: nowIso(), respondedAt: null };
    const other = isSeller ? po.buyerId : po.sellerId;
    const verb = isSeller ? 'offered' : 'requested';
    notify(other, {
      type: 'DISCOUNT_OFFER',
      title: `${pct}% discount ${verb} on ${po.poNumber} — approval needed`,
      message: isSeller
        ? `${req.user.businessName} offers to accept ${fmt(net)} instead of ${fmt(base)} if you settle now (save ${fmt(discountAmount)}). Approve to unlock Pay Now or a 30-day NBFC micro-loan.`
        : context === 'OVERLAP_BRIDGE'
          ? `${req.user.businessName} asks you to accept ${fmt(net)} today via a partner NBFC instead of ${fmt(base)} in ${daysUntil(po.dueDate)} days (${pct}% fee ${fmt(discountAmount)}). Approve or decline.`
          : `${req.user.businessName} asks to settle ${fmt(base)} for ${fmt(net)} (${pct}% discount, ${fmt(discountAmount)}). Approve or decline.`,
      poId: po.id,
      action: { type: 'OPEN_PO', poId: po.id },
    });
    addTimeline(po, `${req.user.businessName} ${verb} a ${pct}% ${context === 'OVERLAP_BRIDGE' ? 'overlap-bridge' : 'early-settlement'} discount — awaiting approval`);
    res.json({ po: decoratePO(po) });
  })
);

api.post(
  '/pos/:id/discount-offer/respond',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    const o = po.discountOffer;
    if (!o || o.status !== 'PENDING') fail(409, `There is no pending discount proposal on ${po.poNumber}`);
    if (o.byUserId === req.user.id) fail(403, 'You cannot approve your own discount proposal');
    if (!OPEN_STATUSES.includes(po.status)) fail(409, `${po.poNumber} is no longer open`);
    const decision = String(req.body?.decision || '').toUpperCase();
    if (!['ACCEPT', 'REJECT'].includes(decision)) fail(400, 'Decision must be ACCEPT or REJECT');
    o.status = decision === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED';
    o.respondedAt = nowIso();
    o.respondedByUserId = req.user.id;
    const accepted = o.status === 'ACCEPTED';
    const net = round2(outstanding(po) * (1 - o.percent / 100));
    const proposerIsBuyer = o.byUserId === po.buyerId;
    notify(o.byUserId, {
      type: 'DISCOUNT_OFFER',
      title: `${req.user.businessName} ${accepted ? 'approved' : 'declined'} the ${o.percent}% discount on ${po.poNumber}`,
      message: accepted
        ? proposerIsBuyer
          ? o.context === 'OVERLAP_BRIDGE'
            ? `Connect a partner NBFC to pay ${req.user.businessName} ${fmt(net)} now.`
            : `You can now pay ${fmt(net)} right away or take a 30-day NBFC micro-loan.`
          : `${req.user.businessName} can now settle for ${fmt(net)}.`
        : 'You can propose a different discount or settle the full amount.',
      poId: po.id,
      action: accepted && proposerIsBuyer && o.context === 'OVERLAP_BRIDGE' ? { type: 'OPEN_OVERLAPS' } : { type: 'OPEN_PO', poId: po.id },
    });
    addTimeline(po, `${req.user.businessName} ${accepted ? 'approved' : 'declined'} the ${o.percent}% discount`);
    res.json({ po: decoratePO(po) });
  })
);

api.post(
  '/pos/:id/discount-offer/withdraw',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    const o = po.discountOffer;
    if (!o || o.status !== 'PENDING') fail(409, `There is no pending discount proposal on ${po.poNumber}`);
    if (o.byUserId !== req.user.id) fail(403, 'Only the party who proposed the discount can withdraw it');
    po.discountOffer = null;
    addTimeline(po, `${req.user.businessName} withdrew the ${o.percent}% discount proposal`);
    res.json({ po: decoratePO(po) });
  })
);

api.post(
  '/pos/:id/nbfc-micro-loan',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    if (po.buyerId !== req.user.id) fail(403, 'Only the buyer can take a micro-loan to settle this invoice');
    if (!OPEN_STATUSES.includes(po.status)) fail(409, `${po.poNumber} is not open for settlement`);
    const pct = requireAgreedDiscount(po, req.body?.discountPercent);
    const lender = pickLender(req.body?.lenderId, LATE_STATUSES.includes(po.status) ? 'deccan' : 'shakti');
    const principal = outstanding(po);
    if (principal <= 0) fail(409, 'Nothing left to settle');
    const isRecovery = LATE_STATUSES.includes(po.status);
    const loan = createLoan({
      type: isRecovery ? 'RECOVERY_MICRO_LOAN' : 'MICRO_LOAN',
      borrowerId: po.buyerId,
      payeeId: po.sellerId,
      lender,
      po,
      principal,
      discountPercent: pct,
      dueDate: dueDateFromToday(30),
      tenureDays: 30,
    });
    po.status = 'SETTLED_VIA_NBFC';
    po.settlement = {
      via: 'NBFC_MICRO_LOAN',
      recovery: isRecovery,
      discountPercent: pct,
      discountAmount: loan.fee,
      sellerReceived: loan.disbursedAmount,
      lenderId: lender.id,
      lenderName: lender.name,
      loanId: loan.id,
      at: nowIso(),
    };
    addTimeline(po, `${lender.name} paid ${fmt(loan.disbursedAmount)} to seller · ${isRecovery ? 'Recovery ' : ''}30-day micro-loan ${loan.loanNumber} to buyer`);
    notify(po.sellerId, {
      type: 'NBFC_PAYOUT',
      title: `${fmt(loan.disbursedAmount)} received for ${po.poNumber}`,
      message: `${lender.name} paid you on behalf of ${req.user.businessName} (${pct}% discount ${fmt(loan.fee)} retained as NBFC fee).${isRecovery ? ' Recovered without litigation.' : ''}`,
      poId: po.id,
      action: { type: 'OPEN_PO', poId: po.id },
    });
    notify(po.buyerId, {
      type: 'LOAN',
      title: `${isRecovery ? 'Recovery ' : ''}Micro-loan ${loan.loanNumber} approved`,
      message: `${lender.name} settled ${po.poNumber}. Repay ${fmt(loan.principal)} within 30 days.`,
      action: { type: 'OPEN_LOANS' },
    });
    onPOClosed(po, `paid by ${lender.name} via ${isRecovery ? 'recovery ' : ''}micro-loan`);
    res.json({ po: decoratePO(po), loan: decorateLoan(loan) });
  })
);

api.post(
  '/pos/:id/mark-overdue',
  route((req, res) => {
    const po = requirePO(req.params.id, req.user);
    if (!OPEN_STATUSES.includes(po.status)) fail(409, 'Only active credit invoices can be moved to overdue/defaulted');
    const today = startOfDay(nowMs());
    if (po.status === 'OVERDUE') {
      po.dueDate = new Date(today - (DEFAULT_AFTER_DAYS + 1) * DAY_MS + 18 * 3_600_000).toISOString();
    } else if (po.status === 'DEFAULTED') {
      fail(409, `${po.poNumber} is already defaulted`);
    } else {
      po.dueDate = new Date(today - DAY_MS + 18 * 3_600_000).toISOString();
    }
    refreshStatuses();
    res.json({ po: decoratePO(po) });
  })
);

// ----- Cashflow overlaps ----------------------------------------------------
api.get(
  '/overlaps/:userId',
  route((req, res) => {
    if (req.params.userId !== req.user.id) fail(403, 'You can only view your own overlaps');
    res.json({ overlaps: findOverlaps(req.user.id) });
  })
);

api.post(
  '/overlaps/finance',
  route((req, res) => {
    const { payablePoId, receivablePoId } = req.body || {};
    const pair = findOverlaps(req.user.id).find((o) => o.payable.poId === payablePoId && o.receivable.poId === receivablePoId);
    if (!pair) fail(409, 'This cashflow overlap is no longer available');
    const payable = getPO(payablePoId);
    const receivable = getPO(receivablePoId);
    const pct = requireAgreedDiscount(payable, req.body?.discountPercent);
    const lender = pickLender(req.body?.lenderId, 'kaveri');
    const loan = createLoan({
      type: 'OVERLAP_BRIDGE',
      borrowerId: req.user.id,
      payeeId: payable.sellerId,
      lender,
      po: payable,
      principal: pair.payable.amount,
      discountPercent: pct,
      dueDate: receivable.dueDate,
      linkedReceivablePoId: receivable.id,
      tenureDays: pair.receivable.dueInDays,
    });
    payable.status = 'SETTLED_VIA_NBFC';
    payable.settlement = {
      via: 'OVERLAP_BRIDGE',
      recovery: false,
      discountPercent: pct,
      discountAmount: loan.fee,
      sellerReceived: loan.disbursedAmount,
      lenderId: lender.id,
      lenderName: lender.name,
      loanId: loan.id,
      linkedReceivablePoNumber: receivable.poNumber,
      at: nowIso(),
    };
    addTimeline(payable, `Cashflow Overlap Bridge: ${lender.name} paid ${fmt(loan.disbursedAmount)} to ${getUser(payable.sellerId).businessName} on behalf of ${req.user.businessName}`);
    addTimeline(receivable, `Linked to bridge loan ${loan.loanNumber} — repayment auto-sweeps when this receivable is paid`);
    notify(payable.sellerId, {
      type: 'NBFC_PAYOUT',
      title: `${fmt(loan.disbursedAmount)} received early for ${payable.poNumber}`,
      message: `${lender.name} paid you ${pair.payable.dueInDays} days early on behalf of ${req.user.businessName} (${pct}% discount ${fmt(loan.fee)}).`,
      poId: payable.id,
      action: { type: 'OPEN_PO', poId: payable.id },
    });
    notify(req.user.id, {
      type: 'OVERLAP',
      title: `Overlap bridged — ${payable.poNumber} paid via ${lender.name}`,
      message: `Bridge loan ${loan.loanNumber}: repay ${fmt(loan.principal)} in ${pair.receivable.dueInDays} days when ${pair.receivable.counterpartyName} pays ${receivable.poNumber}. Fee ${fmt(loan.fee)}.`,
      action: { type: 'OPEN_LOANS' },
    });
    res.json({ loan: decorateLoan(loan), po: decoratePO(payable) });
  })
);

// ----- Loans & notifications -----------------------------------------------
api.get('/loans', (req, res) => {
  res.json({ loans: db().loans.filter((l) => l.borrowerId === req.user.id || l.payeeId === req.user.id).map(decorateLoan) });
});

api.get('/notifications', (req, res) => {
  res.json({ notifications: db().notifications.filter((n) => n.userId === req.user.id) });
});

api.post(
  '/notifications/read-all',
  route((req, res) => {
    db().notifications.forEach((n) => {
      if (n.userId === req.user.id) n.read = true;
    });
    res.json({ ok: true });
  })
);

api.post(
  '/notifications/:id/read',
  route((req, res) => {
    const n = db().notifications.find((x) => x.id === req.params.id && x.userId === req.user.id);
    if (!n) fail(404, 'Notification not found');
    n.read = true;
    res.json({ ok: true });
  })
);

// ----- Recovery consultant workflow ----------------------------------------
function requireConsultation(id, user) {
  const c = db().consultations.find((x) => x.id === id);
  if (!c) fail(404, 'Consultation not found');
  if (c.requesterId !== user.id) fail(403, 'Not your consultation');
  return c;
}

const consultantSay = (c, text) => c.messages.push({ id: nextId('msg'), from: 'consultant', text, at: nowIso() });
const systemSay = (c, text) => c.messages.push({ id: nextId('msg'), from: 'system', text, at: nowIso() });

function consentQuestion(pkg) {
  return `This action carries a fee of ${fmt(pkg.fee)}. Are you okay with this fee before we start the process?`;
}

function consultantReply(c, text) {
  const t = text.toLowerCase();
  const po = getPO(c.poId);
  const buyer = getUser(po.buyerId)?.businessName;
  if (c.status === 'PROCESS_STARTED') {
    return `Your ${c.quote?.title} is in progress. Next milestone: ${c.timeline.find((s) => s.state !== 'done')?.label || 'case review'}. I'll update you here as soon as ${buyer} responds.`;
  }
  if (c.status === 'CLOSED') return 'This file is closed because the invoice has been settled. Reach out anytime if you need help with another invoice.';
  if (/\b(fee|cost|charge|price|pay|money)\b/.test(t)) {
    return "This first consultation is completely free (₹0). I'll only suggest a paid action if the free steps don't work — and nothing starts without your explicit OK.";
  }
  if (/msme|45|samadhaan|section|interest/.test(t)) {
    return 'Under the MSMED Act, 2006 (§15) a buyer must pay a registered MSME within the agreed period, capped at 45 days. If they delay, §16 entitles you to compound interest at 3× the RBI bank rate. And under §43B(h) of the Income Tax Act the buyer cannot claim the expense until paid — a strong lever.';
  }
  if (/gst|180|itc|input/.test(t)) {
    return 'Under GST (Rule 37 of CGST Rules), if the buyer does not pay within 180 days of the invoice, they must reverse the Input Tax Credit with interest. Mentioning this in your reminder usually speeds up payment.';
  }
  if (/template|draft|message|reminder|email|whatsapp/.test(t)) {
    return `Here's a reminder you can send: "Dear ${buyer} Accounts Team, invoice ${po.poNumber} for ${fmt(outstanding(po))} was due on ${new Date(po.dueDate).toDateString()}. As a registered MSME (Udyam ${getUser(po.sellerId)?.udyam}), payment beyond 45 days attracts interest under MSMED Act §16, and unpaid invoices beyond 180 days require ITC reversal under GST. Kindly release payment within 48 hours. — ${getUser(po.sellerId)?.ownerName}"`;
  }
  if (/call|phone|ring/.test(t)) {
    return `Use the "Request a call" panel and I'll ring you within 15 minutes. For the buyer call: be polite, quote ${po.poNumber}, ask for a specific payment date, and note the name of the person you spoke to.`;
  }
  if (/still|not paid|didn.?t pay|no response|ignored|tried|done/.test(t)) {
    if (c.status === 'FREE_CONSULTATION') {
      return 'Thanks for trying. Please tick the three free steps on the left and click "I tried these steps — buyer still hasn\'t paid". I\'ll then propose the right paid action with the exact fee for your approval.';
    }
    return consentQuestion(c.quote);
  }
  if (/thank|ok|okay|great|sure/.test(t)) return "You're welcome! I'm right here if you need anything else.";
  return `Noted. For ${po.poNumber} (${fmt(outstanding(po))} from ${buyer}) my advice is still to complete the free steps first — most MSME dues get cleared at this stage. Ask me for a "reminder template" or about "MSME 45-day" / "GST 180-day" rules anytime.`;
}

api.get('/consultants', (req, res) => {
  res.json({ consultations: db().consultations.filter((c) => c.requesterId === req.user.id) });
});

api.post(
  '/consultants/request',
  route((req, res) => {
    const po = requirePO(req.body?.poId, req.user);
    if (po.sellerId !== req.user.id) fail(403, 'Recovery consultations are available to the seller of an unpaid invoice');
    if (!LATE_STATUSES.includes(po.status)) fail(409, 'Recovery consultation is available only for OVERDUE or DEFAULTED invoices');
    const channel = req.body?.channel === 'CALL' ? 'CALL' : 'TEXT';
    const existing = db().consultations.find((c) => c.poId === po.id && c.status !== 'CLOSED');
    if (existing) return res.json({ consultation: existing });
    const buyer = getUser(po.buyerId);
    const amt = outstanding(po);
    const c = {
      id: nextId('cons'),
      poId: po.id,
      poNumber: po.poNumber,
      requesterId: req.user.id,
      buyerName: buyer.businessName,
      amount: amt,
      channel,
      status: 'FREE_CONSULTATION',
      consultant: CONSULTANT,
      steps: FREE_STEPS.map((s) => ({ ...s, done: false })),
      callRequests: [],
      quote: null,
      consentAt: null,
      paidAt: null,
      paymentId: null,
      timeline: [],
      messages: [],
      createdAt: nowIso(),
    };
    systemSay(c, `Recovery file opened for ${po.poNumber} · ${buyer.businessName} · ${fmt(amt)} overdue by ${-daysUntil(po.dueDate)} days. Step 1 — Free Initial Consultation (₹0).`);
    consultantSay(c, `Vanakkam ${req.user.ownerName.split(' ')[0]}! I'm ${CONSULTANT.name}, ${CONSULTANT.title}. Before we spend a single rupee, let's try three zero-fee steps — they recover most overdue MSME invoices.`);
    consultantSay(
      c,
      `1️⃣ Make a polite, firm cold call to the accounts desk at ${buyer.businessName} and ask for a committed payment date.\n2️⃣ Send a formal reminder quoting the MSME 45-day rule (MSMED Act §15–16, interest at 3× RBI rate) and the GST 180-day ITC-reversal rule.\n3️⃣ Warn them that formal escalation / an advocate's legal notice will follow if unpaid in 48 hours.\n\nTick each step once done. If the buyer still hasn't paid, tell me and I'll suggest a paid action — only with your explicit OK.`
    );
    if (channel === 'CALL') {
      c.callRequests.push({ id: nextId('call'), phone: req.user.phone, slot: 'Within 15 minutes', status: 'SCHEDULED', at: nowIso() });
      consultantSay(c, `I've also scheduled a call back to ${req.user.phone} within 15 minutes to walk you through this.`);
    }
    db().consultations.unshift(c);
    addTimeline(po, `Seller opened a free recovery consultation with ${CONSULTANT.name}`);
    notify(req.user.id, {
      type: 'CONSULTANT',
      title: `${CONSULTANT.name} replied on ${po.poNumber}`,
      message: 'Your free consultation is open with 3 zero-fee recovery steps to try first.',
      poId: po.id,
      action: { type: 'OPEN_CONSULT', consultationId: c.id },
    });
    res.status(201).json({ consultation: c });
  })
);

api.post(
  '/consultants/:id/message',
  route((req, res) => {
    const c = requireConsultation(req.params.id, req.user);
    const text = String(req.body?.text || '').trim().slice(0, 1000);
    if (!text) fail(400, 'Message cannot be empty');
    c.messages.push({ id: nextId('msg'), from: 'user', text, at: nowIso() });
    consultantSay(c, consultantReply(c, text));
    res.json({ consultation: c });
  })
);

api.post(
  '/consultants/:id/call',
  route((req, res) => {
    const c = requireConsultation(req.params.id, req.user);
    const phone = String(req.body?.phone || req.user.phone).trim().slice(0, 20);
    if (!/^[+\d][\d\s-]{7,}$/.test(phone)) fail(400, 'Please enter a valid phone number');
    const slot = String(req.body?.slot || 'Within 15 minutes').slice(0, 60);
    c.callRequests.push({ id: nextId('call'), phone, slot, status: 'SCHEDULED', at: nowIso() });
    systemSay(c, `📞 Call back requested on ${phone} · ${slot}`);
    consultantSay(c, `Got it — I'll call you on ${phone} (${slot.toLowerCase()}). Keep the ${c.poNumber} invoice, delivery challan and any WhatsApp/email trail handy.`);
    notify(req.user.id, {
      type: 'CONSULTANT',
      title: 'Call back scheduled',
      message: `${CONSULTANT.name} will call ${phone} · ${slot}.`,
      action: { type: 'OPEN_CONSULT', consultationId: c.id },
    });
    res.json({ consultation: c });
  })
);

api.post(
  '/consultants/:id/steps',
  route((req, res) => {
    const c = requireConsultation(req.params.id, req.user);
    const step = c.steps.find((s) => s.id === req.body?.stepId);
    if (!step) fail(400, 'Unknown step');
    step.done = !!req.body?.done;
    step.doneAt = step.done ? nowIso() : null;
    res.json({ consultation: c });
  })
);

api.post(
  '/consultants/:id/free-steps-tried',
  route((req, res) => {
    const c = requireConsultation(req.params.id, req.user);
    if (c.status !== 'FREE_CONSULTATION') fail(409, 'Free steps are already confirmed for this consultation');
    if (c.steps.some((s) => !s.done)) fail(400, 'Please complete (tick) all three free steps first');
    c.messages.push({ id: nextId('msg'), from: 'user', text: "I tried these steps — buyer still hasn't paid.", at: nowIso() });
    c.status = 'QUOTE_SENT';
    c.quote = { ...CONSULT_PACKAGES[0] };
    consultantSay(
      c,
      `Thanks for trying the free steps, I understand it's frustrating. The next effective step is a paid action:\n\n⚖️ ${CONSULT_PACKAGES[0].title} — Fee ${fmt(CONSULT_PACKAGES[0].fee)}\n${CONSULT_PACKAGES[0].description}\n\n(If you want end-to-end handling, the ${CONSULT_PACKAGES[1].title} is ${fmt(CONSULT_PACKAGES[1].fee)}.)`
    );
    consultantSay(c, consentQuestion(c.quote));
    notify(req.user.id, {
      type: 'CONSULTANT',
      title: `Paid action proposed for ${c.poNumber}`,
      message: `${c.quote.title} · ${fmt(c.quote.fee)}. Nothing starts without your consent.`,
      action: { type: 'OPEN_CONSULT', consultationId: c.id },
    });
    res.json({ consultation: c });
  })
);

api.post(
  '/consultants/:id/select-package',
  route((req, res) => {
    const c = requireConsultation(req.params.id, req.user);
    if (!['QUOTE_SENT', 'AWAITING_PAYMENT'].includes(c.status)) fail(409, 'Package can be changed only before payment');
    const pkg = CONSULT_PACKAGES.find((p) => p.id === req.body?.packageId);
    if (!pkg) fail(400, 'Unknown package');
    if (c.quote?.id !== pkg.id) {
      c.quote = { ...pkg };
      c.status = 'QUOTE_SENT';
      c.consentAt = null;
      c.messages.push({ id: nextId('msg'), from: 'user', text: `I'd like the ${pkg.title}.`, at: nowIso() });
      consultantSay(c, `Sure — ${pkg.title}: ${pkg.description}\n\n${consentQuestion(pkg)}`);
    }
    res.json({ consultation: c });
  })
);

api.post(
  '/consultants/:id/consent',
  route((req, res) => {
    const c = requireConsultation(req.params.id, req.user);
    if (!['QUOTE_SENT', 'AWAITING_PAYMENT'].includes(c.status) || !c.quote) fail(409, 'No paid action is awaiting consent');
    if (c.status === 'QUOTE_SENT') {
      c.status = 'AWAITING_PAYMENT';
      c.consentAt = nowIso();
      c.messages.push({ id: nextId('msg'), from: 'user', text: `Yes, I agree to the fee of ${fmt(c.quote.fee)}.`, at: nowIso() });
      consultantSay(c, `Thank you for confirming. Please complete the ${fmt(c.quote.fee)} payment via Razorpay — I'll start the process the moment it's received.`);
    }
    res.json({ consultation: c });
  })
);

api.post(
  '/consultants/:id/decline',
  route((req, res) => {
    const c = requireConsultation(req.params.id, req.user);
    if (!['QUOTE_SENT', 'AWAITING_PAYMENT'].includes(c.status)) fail(409, 'Nothing to decline');
    c.status = 'QUOTE_SENT';
    c.consentAt = null;
    c.messages.push({ id: nextId('msg'), from: 'user', text: 'Not right now, thanks.', at: nowIso() });
    consultantSay(c, 'No problem at all — nothing has been charged and nothing will start without your OK. You can also offer the buyer a Recovery Micro-Loan option from the invoice screen. I\'m here when you are ready.');
    res.json({ consultation: c });
  })
);

// ----- Payments (Razorpay Test Mode + built-in simulator fallback) ---------
function resolvePayment(user, body) {
  const { purpose, refId } = body || {};
  switch (purpose) {
    case 'PO_ADVANCE': {
      const po = requirePO(refId, user);
      if (po.buyerId !== user.id) fail(403, 'Only the buyer can pay the advance');
      if (!OPEN_STATUSES.includes(po.status)) fail(409, po.status === 'PENDING_OTP' ? 'Verify the PO with OTP before paying the advance' : 'This PO is not open');
      const due = round2(po.advanceAmount - po.advancePaid);
      if (due <= 0) fail(409, 'Advance is already paid');
      return { amount: due, description: `Part-advance for ${po.poNumber}`, payeeName: getUser(po.sellerId).businessName };
    }
    case 'PO_CREDIT': {
      const po = requirePO(refId, user);
      if (po.buyerId !== user.id) fail(403, 'Only the buyer can pay this invoice');
      if (!OPEN_STATUSES.includes(po.status)) fail(409, 'This PO is not open for payment');
      const max = outstanding(po);
      const amount = body.amount != null ? round2(toNumber(body.amount, 'Amount')) : max;
      if (amount < 1 || amount > max) fail(400, `Amount must be between ₹1 and ${fmt(max)}`);
      return { amount, description: `${amount < max ? 'Part payment' : 'Full payment'} for ${po.poNumber}`, payeeName: getUser(po.sellerId).businessName };
    }
    case 'PO_DISCOUNT': {
      const po = requirePO(refId, user);
      if (po.buyerId !== user.id) fail(403, 'Only the buyer can pay this invoice');
      if (!OPEN_STATUSES.includes(po.status)) fail(409, 'This PO is not open for payment');
      const pct = requireAgreedDiscount(po, body.discountPercent);
      const base = outstanding(po);
      const discountAmount = round2((base * pct) / 100);
      return { amount: round2(base - discountAmount), discountPercent: pct, discountAmount, description: `Discounted settlement (${pct}%) for ${po.poNumber}`, payeeName: getUser(po.sellerId).businessName };
    }
    case 'LOAN_REPAY': {
      const loan = getLoan(refId);
      if (!loan || loan.borrowerId !== user.id) fail(404, 'Loan not found');
      if (loan.status === 'REPAID') fail(409, 'Loan is already repaid');
      return { amount: loan.principal, description: `Repay ${loan.loanNumber} to ${loan.lenderName}`, payeeName: loan.lenderName };
    }
    case 'CONSULT_FEE': {
      const c = requireConsultation(refId, user);
      if (c.status !== 'AWAITING_PAYMENT' || !c.consentAt) fail(409, 'Please agree to the fee before paying');
      return { amount: c.quote.fee, description: `${c.quote.title} (${c.poNumber})`, payeeName: CONSULTANT.name };
    }
    default:
      fail(400, 'Unknown payment purpose');
  }
}

function applyPayment(order, user, paymentId) {
  const s = db();
  const record = { id: nextId('pmt'), orderId: order.id, paymentId, purpose: order.purpose, refId: order.refId, amount: order.amount, userId: user.id, mode: order.mode === 'razorpay' ? 'RAZORPAY_TEST' : 'RAZORPAY_SIMULATOR', at: nowIso() };
  s.payments.push(record);
  switch (order.purpose) {
    case 'PO_ADVANCE': {
      const po = getPO(order.refId);
      po.advancePaid = round2(po.advancePaid + order.amount);
      po.payments.push(record);
      if (po.status === 'ACTIVE_CREDIT') po.status = 'ADVANCE_PAID';
      addTimeline(po, `Part-advance of ${fmt(order.amount)} paid via Razorpay (${paymentId})`);
      notify(po.sellerId, { type: 'PAYMENT', title: `Advance received for ${po.poNumber}`, message: `${user.businessName} paid ${fmt(order.amount)} part-advance via Razorpay. ${fmt(outstanding(po))} remains on trade credit.`, poId: po.id, action: { type: 'OPEN_PO', poId: po.id } });
      notify(user.id, { type: 'PAYMENT', title: `Advance paid for ${po.poNumber}`, message: `${fmt(order.amount)} paid to ${getUser(po.sellerId).businessName}.`, poId: po.id });
      return { po: decoratePO(po) };
    }
    case 'PO_CREDIT': {
      const po = getPO(order.refId);
      const advDue = Math.max(0, round2(po.advanceAmount - po.advancePaid));
      const toAdv = Math.min(advDue, order.amount);
      po.advancePaid = round2(po.advancePaid + toAdv);
      po.creditPaid = round2(po.creditPaid + order.amount - toAdv);
      po.payments.push(record);
      const left = round2(po.totalAmount - po.advancePaid - po.creditPaid);
      if (left <= 0.5) {
        po.status = 'SETTLED';
        po.settlement = { via: 'RAZORPAY', discountPercent: 0, discountAmount: 0, paidAmount: order.amount, at: nowIso() };
        addTimeline(po, `Fully settled — ${fmt(order.amount)} paid via Razorpay`);
        onPOClosed(po, `paid in full via Razorpay`);
      } else {
        if (CURRENT_STATUSES.includes(po.status)) po.status = 'PARTIALLY_SETTLED';
        addTimeline(po, `Part payment of ${fmt(order.amount)} received via Razorpay · ${fmt(left)} outstanding`);
      }
      notify(po.sellerId, { type: 'PAYMENT', title: `Payment received for ${po.poNumber}`, message: `${user.businessName} paid ${fmt(order.amount)} via Razorpay.${left > 0.5 ? ` ${fmt(left)} still outstanding.` : ' Invoice fully settled.'}`, poId: po.id, action: { type: 'OPEN_PO', poId: po.id } });
      notify(user.id, { type: 'PAYMENT', title: `Paid ${fmt(order.amount)} for ${po.poNumber}`, message: left > 0.5 ? `${fmt(left)} remaining.` : 'Invoice fully settled. Trust score boosted.', poId: po.id });
      if (left <= 0.5) user.trustScore = Math.min(900, user.trustScore + 5);
      return { po: decoratePO(po) };
    }
    case 'PO_DISCOUNT': {
      const po = getPO(order.refId);
      const isRecovery = LATE_STATUSES.includes(po.status);
      po.creditPaid = round2(po.creditPaid + order.amount);
      po.payments.push(record);
      po.status = 'SETTLED';
      po.settlement = { via: 'RAZORPAY_DISCOUNT', recovery: isRecovery, discountPercent: order.discountPercent, discountAmount: order.discountAmount, paidAmount: order.amount, at: nowIso() };
      addTimeline(po, `Settled at ${order.discountPercent}% discount — ${fmt(order.amount)} paid via Razorpay (saved ${fmt(order.discountAmount)})`);
      notify(po.sellerId, { type: 'PAYMENT', title: `${fmt(order.amount)} received for ${po.poNumber}`, message: `${user.businessName} settled at ${order.discountPercent}% discount (${fmt(order.discountAmount)}) via Razorpay.${isRecovery ? ' Overdue invoice recovered.' : ''}`, poId: po.id, action: { type: 'OPEN_PO', poId: po.id } });
      notify(user.id, { type: 'PAYMENT', title: `${po.poNumber} settled — you saved ${fmt(order.discountAmount)}`, message: `${fmt(order.amount)} paid via Razorpay.`, poId: po.id });
      user.trustScore = Math.min(900, user.trustScore + 5);
      onPOClosed(po, `paid at ${order.discountPercent}% discount via Razorpay`);
      return { po: decoratePO(po) };
    }
    case 'LOAN_REPAY': {
      const loan = getLoan(order.refId);
      loan.status = 'REPAID';
      loan.repaidAt = nowIso();
      loan.repaidVia = 'RAZORPAY';
      loan.paymentId = paymentId;
      notify(user.id, { type: 'LOAN', title: `Loan ${loan.loanNumber} repaid`, message: `${fmt(order.amount)} repaid to ${loan.lenderName} via Razorpay. Trust score boosted.`, action: { type: 'OPEN_LOANS' } });
      user.trustScore = Math.min(900, user.trustScore + 3);
      return { loan: decorateLoan(loan) };
    }
    case 'CONSULT_FEE': {
      const c = s.consultations.find((x) => x.id === order.refId);
      c.status = 'PROCESS_STARTED';
      c.paidAt = nowIso();
      c.paymentId = paymentId;
      const day = (d) => new Date(nowMs() + d * DAY_MS).toISOString();
      c.timeline = [
        { label: 'Fee received & case file opened', at: day(0), state: 'done' },
        { label: 'Documents verified (PO, OTP log, invoice, challan)', at: day(0), state: 'done' },
        { label: 'Advocate demand notice drafted & dispatched (Speed Post + email)', at: day(1), state: 'active' },
        { label: '7-day follow-up call with buyer', at: day(7), state: 'pending' },
        { label: c.quote.id === 'FULL_RECOVERY' ? 'MSEFC reference filed with interest computation (3× RBI rate)' : 'MSME Samadhaan / ODR mediation filing if unpaid', at: day(15), state: 'pending' },
        { label: 'Mediation / conciliation hearing', at: day(45), state: 'pending' },
      ];
      systemSay(c, `✅ Payment of ${fmt(order.amount)} received (Razorpay ${paymentId}). Status: PROCESS_STARTED.`);
      consultantSay(c, `Thank you! I've started the ${c.quote.title}. The advocate demand notice will be dispatched to ${c.buyerName} within 24 hours. You can track every milestone in the recovery timeline.`);
      const po = getPO(c.poId);
      if (po) addTimeline(po, `Paid recovery action started: ${c.quote.title}`);
      notify(user.id, { type: 'CONSULTANT', title: `Recovery process started for ${c.poNumber}`, message: `${c.quote.title} is now in progress.`, action: { type: 'OPEN_CONSULT', consultationId: c.id } });
      if (po) notify(po.buyerId, { type: 'CONSULTANT', title: `Formal recovery initiated on ${po.poNumber}`, message: `${getUser(po.sellerId).businessName} has engaged ${CONSULTANT.name}. Settle now (discount or Recovery Micro-Loan available) to avoid a legal notice.`, poId: po.id, action: { type: 'OPEN_PO', poId: po.id } });
      return { consultation: c };
    }
    default:
      return {};
  }
}

api.post(
  '/payments/create-order',
  route(async (req, res) => {
    const resolved = resolvePayment(req.user, req.body);
    const s = db();
    const amountPaise = Math.round(resolved.amount * 100);
    let mode = 'simulator';
    let orderId = `order_SIM${crypto.randomBytes(7).toString('hex')}`;
    let fallbackReason = null;
    if (razorpay && !req.body?.preferSimulator) {
      try {
        const rzpOrder = await razorpay.orders.create({
          amount: amountPaise,
          currency: 'INR',
          receipt: `cs_${Date.now()}`.slice(0, 40),
          notes: { purpose: req.body.purpose, refId: String(req.body.refId), userId: req.user.id },
        });
        orderId = rzpOrder.id;
        mode = 'razorpay';
      } catch (err) {
        fallbackReason = err?.error?.description || err?.message || 'Razorpay unavailable';
        console.warn('[razorpay] order creation failed, falling back to simulator:', fallbackReason);
      }
    } else if (razorpay) {
      fallbackReason = 'Razorpay checkout script not loaded in browser';
    }
    s.orders[orderId] = {
      id: orderId,
      mode,
      purpose: req.body.purpose,
      refId: req.body.refId,
      userId: req.user.id,
      amount: resolved.amount,
      discountPercent: resolved.discountPercent,
      discountAmount: resolved.discountAmount,
      status: 'CREATED',
      createdAt: nowIso(),
    };
    res.json({
      orderId,
      mode,
      keyId: mode === 'razorpay' ? RZP_KEY_ID : null,
      amount: resolved.amount,
      amountPaise,
      currency: 'INR',
      description: resolved.description,
      payeeName: resolved.payeeName,
      fallbackReason,
      prefill: { name: req.user.ownerName, email: req.user.email, contact: req.user.phone.replace(/\s/g, '') },
    });
  })
);

api.post(
  '/payments/verify',
  route((req, res) => {
    const { orderId, paymentId, signature } = req.body || {};
    const order = db().orders[orderId];
    if (!order) fail(404, 'Payment order not found (the demo may have been reset)');
    if (order.userId !== req.user.id) fail(403, 'This payment belongs to another user');
    if (order.status === 'PAID') return res.json({ ok: true, alreadyProcessed: true });
    if (!paymentId) fail(400, 'Missing payment id');
    if (order.mode === 'razorpay') {
      const expected = crypto.createHmac('sha256', RZP_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
      const sig = String(signature || '');
      if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
        fail(400, 'Payment signature verification failed');
      }
    }
    // Re-validate business rules in case state changed since order creation.
    resolvePayment(req.user, { purpose: order.purpose, refId: order.refId, amount: order.purpose === 'PO_CREDIT' ? order.amount : undefined, discountPercent: order.discountPercent });
    order.status = 'PAID';
    order.paymentId = paymentId;
    const result = applyPayment(order, req.user, paymentId);
    res.json({ ok: true, paymentId, amount: order.amount, purpose: order.purpose, ...result });
  })
);

app.use('/api', api);
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'API route not found')));

// ---------------------------------------------------------------------------
// Static frontend (Vite build) + SPA fallback
// ---------------------------------------------------------------------------
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));
} else {
  app.get('/', (_req, res) =>
    res.type('text').send('ClearSetu API is running. Build the frontend with `npm run build` (or use `npm run dev`) to serve the UI.')
  );
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Upload too large (max 10 MB per request)' });
  if (err instanceof SyntaxError && 'body' in err) return res.status(400).json({ error: 'Invalid JSON body' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
});

app.listen(PORT, () => {
  console.log(`ClearSetu running on http://localhost:${PORT} · payments: ${razorpay ? 'Razorpay Test Mode' : 'built-in Razorpay-style simulator'}`);
});
