// ClearSetu in-memory data store (no database). Call resetStore() to restore seed data.
import { buildInvoiceSvg, buildChallanSvg, toSvgDataUrl } from '../shared/sampleBills.js';

export const DAY_MS = 86_400_000;
export const DEFAULT_AFTER_DAYS = 15; // days past due after which an OVERDUE invoice becomes DEFAULTED
export const DEMO_OTP = '0000';
export const CREDIT_PERIODS = [10, 15, 30, 45, 60];

export const OPEN_STATUSES = ['ACTIVE_CREDIT', 'ADVANCE_PAID', 'PARTIALLY_SETTLED', 'OVERDUE', 'DEFAULTED'];
export const CURRENT_STATUSES = ['ACTIVE_CREDIT', 'ADVANCE_PAID', 'PARTIALLY_SETTLED'];
export const LATE_STATUSES = ['OVERDUE', 'DEFAULTED'];

export const LENDERS = [
  { id: 'shakti', name: 'Shakti MSME Finance NBFC', tagline: 'Women-led MSME lender · Coimbatore', baseRate: '14–18% p.a.' },
  { id: 'kaveri', name: 'Kaveri Capital NBFC', tagline: 'Supply-chain finance specialist · Chennai', baseRate: '13–17% p.a.' },
  { id: 'deccan', name: 'Deccan Udyam Credit NBFC', tagline: 'Recovery & bridge finance · Bengaluru', baseRate: '16–22% p.a.' },
];

export const CONSULTANT = {
  name: 'Adv. Meenakshi Raman',
  title: 'MSME Payment Recovery Specialist',
  experience: '12 yrs · MSEFC, MSME Samadhaan & ODR cases',
  phone: '+91 98400 12345',
  languages: 'Tamil · English · Hindi',
};

export const CONSULT_PACKAGES = [
  {
    id: 'DEMAND_NOTICE',
    title: 'Advocate Demand Notice & Mediation Filing',
    fee: 1499,
    description:
      'Advocate-signed demand notice under MSMED Act §15–16 (Speed Post + email), follow-up call, and MSME Samadhaan / ODR mediation filing if unpaid.',
  },
  {
    id: 'FULL_RECOVERY',
    title: 'Full Recovery & Legal Documentation Package',
    fee: 2999,
    description:
      'Everything in Demand Notice + complete case documentation, MSEFC reference preparation, interest computation at 3× RBI bank rate and hearing support.',
  },
];

export const FREE_STEPS = [
  { id: 'call', label: "Make a polite, firm cold call to the buyer's accounts desk" },
  { id: 'reminder', label: 'Send a formal reminder quoting MSME 45-day / GST 180-day compliance rules' },
  { id: 'warning', label: 'Warn the buyer that formal escalation / legal notice will follow if unpaid in 48 hours' },
];

let state = null;

export const db = () => state;
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const nowMs = () => Date.now() + (state?.clockOffsetDays || 0) * DAY_MS;
export const nowIso = () => new Date(nowMs()).toISOString();
export const dayIndex = (ms) => Math.floor(ms / DAY_MS);
export const startOfDay = (ms) => dayIndex(ms) * DAY_MS;
export const daysUntil = (iso) => (iso ? dayIndex(new Date(iso).getTime()) - dayIndex(nowMs()) : null);
// Due dates are anchored at 18:00 UTC so the calendar day is stable for IST users too.
export const dueDateFromToday = (days) => new Date(startOfDay(nowMs()) + days * DAY_MS + 18 * 3_600_000).toISOString();

export function nextId(prefix) {
  state.seq += 1;
  return `${prefix}_${state.seq}`;
}

export const getUser = (id) => state.users.find((u) => u.id === id);
export const getPO = (id) => state.pos.find((p) => p.id === id);
export const getLoan = (id) => state.loans.find((l) => l.id === id);
export const getLender = (id) => LENDERS.find((l) => l.id === id);

export function publicUser(u) {
  if (!u) return null;
  const { password, ...rest } = u;
  return rest;
}

export function notify(userId, { type, title, message, poId = null, action = null }) {
  const n = { id: nextId('ntf'), userId, type, title, message, poId, action, read: false, createdAt: nowIso() };
  state.notifications.unshift(n);
  return n;
}

export function addTimeline(po, text) {
  po.timeline.push({ at: nowIso(), text });
}

export function outstanding(po) {
  if (!OPEN_STATUSES.includes(po.status)) return 0;
  return Math.max(0, round2(po.totalAmount - po.advancePaid - po.creditPaid));
}

export function baseOpenStatus(po) {
  if (po.creditPaid > 0) return 'PARTIALLY_SETTLED';
  if (po.advanceAmount > 0 && po.advancePaid >= po.advanceAmount && po.statusBeforeLate === 'ADVANCE_PAID') return 'ADVANCE_PAID';
  return 'ACTIVE_CREDIT';
}

/** Discount proposal on a PO with amounts computed against the current outstanding balance. */
export function discountView(po) {
  const o = po.discountOffer;
  if (!o) return null;
  const base = outstanding(po);
  const discountAmount = round2((base * o.percent) / 100);
  return { ...o, base, discountAmount, net: round2(base - discountAmount), proposedByRole: o.byUserId === po.sellerId ? 'SELLER' : 'BUYER' };
}

export function decoratePO(po, { includePhotos = false } = {}) {
  const seller = getUser(po.sellerId);
  const buyer = getUser(po.buyerId);
  const dueInDays = daysUntil(po.dueDate);
  const consultation = state.consultations.find((c) => c.poId === po.id);
  const { billPhotos, ...rest } = po;
  return {
    ...rest,
    ...(includePhotos ? { billPhotos } : {}),
    billPhotoCount: billPhotos.length,
    sellerName: seller?.businessName,
    sellerGstin: seller?.gstin,
    buyerName: buyer?.businessName,
    buyerGstin: buyer?.gstin,
    outstanding: outstanding(po),
    discountOffer: discountView(po),
    agreedDiscountPercent: po.discountOffer?.status === 'ACCEPTED' ? po.discountOffer.percent : null,
    advanceDue: OPEN_STATUSES.includes(po.status) ? Math.max(0, round2(po.advanceAmount - po.advancePaid)) : 0,
    dueInDays,
    daysOverdue: dueInDays !== null && dueInDays < 0 ? -dueInDays : 0,
    isLate: LATE_STATUSES.includes(po.status),
    consultationId: consultation?.id || null,
  };
}

export function decorateLoan(loan) {
  const dueInDays = daysUntil(loan.dueDate);
  return {
    ...loan,
    borrowerName: getUser(loan.borrowerId)?.businessName,
    payeeName: getUser(loan.payeeId)?.businessName,
    linkedReceivablePoNumber: loan.linkedReceivablePoId ? getPO(loan.linkedReceivablePoId)?.poNumber : null,
    dueInDays,
  };
}

/** Transition open POs to OVERDUE / DEFAULTED and loans to OVERDUE based on the demo clock. */
export function refreshStatuses() {
  for (const po of state.pos) {
    if (!OPEN_STATUSES.includes(po.status) || !po.dueDate) continue;
    const d = daysUntil(po.dueDate);
    let next = po.status;
    if (d < 0) next = -d > DEFAULT_AFTER_DAYS ? 'DEFAULTED' : 'OVERDUE';
    else if (LATE_STATUSES.includes(po.status)) next = baseOpenStatus(po);
    if (next === po.status) continue;
    if (!LATE_STATUSES.includes(po.status)) po.statusBeforeLate = po.status;
    po.status = next;
    const amt = outstanding(po);
    if (next === 'OVERDUE' || next === 'DEFAULTED') {
      const label = next === 'OVERDUE' ? 'overdue' : `DEFAULTED (${-d} days past due)`;
      addTimeline(po, `Invoice marked ${label}`);
      notify(po.sellerId, {
        type: 'OVERDUE',
        title: `${po.poNumber} is ${next === 'OVERDUE' ? 'overdue' : 'defaulted'}`,
        message: `${getUser(po.buyerId)?.businessName} has not paid ${fmt(amt)}. Offer a recovery discount or consult a recovery specialist (first consultation is free).`,
        poId: po.id,
        action: { type: 'OPEN_PO', poId: po.id },
      });
      notify(po.buyerId, {
        type: 'OVERDUE',
        title: `${po.poNumber} payment is ${next === 'OVERDUE' ? 'overdue' : 'defaulted'}`,
        message: `You owe ${fmt(amt)} to ${getUser(po.sellerId)?.businessName}. Settle now at a discount or take a 30-day Recovery Micro-Loan to protect your trust score.`,
        poId: po.id,
        action: { type: 'OPEN_PO', poId: po.id },
      });
    } else {
      addTimeline(po, 'Due date moved — invoice back to active credit');
    }
  }
  for (const loan of state.loans) {
    if (loan.status === 'ACTIVE' && daysUntil(loan.dueDate) < 0) {
      loan.status = 'OVERDUE';
      notify(loan.borrowerId, {
        type: 'LOAN',
        title: `Loan ${loan.loanNumber} is overdue`,
        message: `Repay ${fmt(loan.principal)} to ${loan.lenderName} to avoid penal charges.`,
        action: { type: 'OPEN_LOANS' },
      });
    }
  }
}

export function fmt(n) {
  const v = round2(n);
  return '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
}

/** Overlap engine: A owes B in X days, C owes A in Y days, Y > X → (Y - X)-day cashflow gap. */
export function findOverlaps(userId) {
  const isCurrent = (p) => CURRENT_STATUSES.includes(p.status) && outstanding(p) > 0 && daysUntil(p.dueDate) >= 0;
  const payables = state.pos.filter((p) => p.buyerId === userId && isCurrent(p));
  const receivables = state.pos.filter((p) => p.sellerId === userId && isCurrent(p));
  const pairs = [];
  for (const pay of payables) {
    const x = daysUntil(pay.dueDate);
    for (const rec of receivables) {
      const y = daysUntil(rec.dueDate);
      if (y <= x) continue;
      const payAmt = outstanding(pay);
      const recAmt = outstanding(rec);
      pairs.push({
        id: `${pay.id}__${rec.id}`,
        payable: {
          poId: pay.id,
          poNumber: pay.poNumber,
          counterpartyId: pay.sellerId,
          counterpartyName: getUser(pay.sellerId)?.businessName,
          amount: payAmt,
          dueInDays: x,
          dueDate: pay.dueDate,
          discountOffer: discountView(pay),
        },
        receivable: {
          poId: rec.id,
          poNumber: rec.poNumber,
          counterpartyId: rec.buyerId,
          counterpartyName: getUser(rec.buyerId)?.businessName,
          amount: recAmt,
          dueInDays: y,
          dueDate: rec.dueDate,
        },
        overlapDays: y - x,
        coverageRatio: payAmt > 0 ? round2(recAmt / payAmt) : 0,
        fullyCovered: recAmt >= payAmt,
      });
    }
  }
  return pairs.sort((a, b) => a.payable.dueInDays - b.payable.dueInDays || a.overlapDays - b.overlapDays);
}

export function computeKpis(userId) {
  const mine = state.pos.filter((p) => p.sellerId === userId || p.buyerId === userId);
  const sum = (arr) => round2(arr.reduce((s, p) => s + outstanding(p), 0));
  const overlaps = findOverlaps(userId);
  const overlapPayables = new Map(overlaps.map((o) => [o.payable.poId, o.payable.amount]));
  const late = mine.filter((p) => LATE_STATUSES.includes(p.status));
  const activeLoans = state.loans.filter((l) => l.borrowerId === userId && l.status !== 'REPAID');
  return {
    totalReceivables: sum(mine.filter((p) => p.sellerId === userId)),
    receivablesCount: mine.filter((p) => p.sellerId === userId && outstanding(p) > 0).length,
    totalPayables: sum(mine.filter((p) => p.buyerId === userId)),
    payablesCount: mine.filter((p) => p.buyerId === userId && outstanding(p) > 0).length,
    overlapCount: overlaps.length,
    overlapAmount: round2([...overlapPayables.values()].reduce((s, v) => s + v, 0)),
    activeLoansAmount: round2(activeLoans.reduce((s, l) => s + l.principal, 0)),
    activeLoansCount: activeLoans.length,
    lateAmount: sum(late),
    lateCount: late.length,
    lateReceivables: sum(late.filter((p) => p.sellerId === userId)),
    latePayables: sum(late.filter((p) => p.buyerId === userId)),
    pendingOtpCount: mine.filter((p) => p.status === 'PENDING_OTP' && p.buyerId === userId).length,
  };
}

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------
function buildSeed() {
  const today = startOfDay(Date.now());
  const at = (d, h = 5) => new Date(today + d * DAY_MS + h * 3_600_000).toISOString();
  const dueAt = (d) => new Date(today + d * DAY_MS + 18 * 3_600_000).toISOString();

  const users = [
    {
      id: 'u_aarav',
      username: 'aarav_textiles',
      password: 'Pass@1234',
      businessName: 'Aarav Textiles',
      ownerName: 'Aarav Sharma',
      gstin: '33AABCA1234F1Z5',
      udyam: 'UDYAM-TN-02-0011223',
      creditLimit: 1500000,
      trustScore: 840,
      city: 'Tiruppur, Tamil Nadu',
      sector: 'Fabric processing & trading',
      phone: '+91 98430 11223',
      email: 'accounts@aaravtextiles.in',
    },
    {
      id: 'u_bharath',
      username: 'bharath_fabrics',
      password: 'Pass@1234',
      businessName: 'Bharath Fabrics',
      ownerName: 'Bharath Kumar',
      gstin: '33AABCB5678G1Z2',
      udyam: 'UDYAM-TN-02-0044556',
      creditLimit: 1200000,
      trustScore: 790,
      city: 'Erode, Tamil Nadu',
      sector: 'Cotton yarn spinning',
      phone: '+91 98940 44556',
      email: 'bharath@bharathfabrics.in',
    },
    {
      id: 'u_charu',
      username: 'charu_garments',
      password: 'Pass@1234',
      businessName: 'Charu Garments',
      ownerName: 'Charu Priya',
      gstin: '33AABCC9012H1Z9',
      udyam: 'UDYAM-TN-02-0077889',
      creditLimit: 1800000,
      trustScore: 880,
      city: 'Coimbatore, Tamil Nadu',
      sector: 'Garment manufacturing & export',
      phone: '+91 99440 77889',
      email: 'finance@charugarments.in',
    },
    {
      id: 'u_deepak',
      username: 'deepak_traders',
      password: 'Pass@1234',
      businessName: 'Deepak Traders',
      ownerName: 'Deepak Nair',
      gstin: '33AABCD3456J1Z1',
      udyam: 'UDYAM-TN-02-0099001',
      creditLimit: 800000,
      trustScore: 640,
      city: 'Salem, Tamil Nadu',
      sector: 'Textile wholesale & retail',
      phone: '+91 97890 99001',
      email: 'deepak@deepaktraders.in',
    },
  ];
  const name = (id) => users.find((u) => u.id === id).businessName;
  const gstin = (id) => users.find((u) => u.id === id).gstin;

  const makePO = ({
    num,
    sellerId,
    buyerId,
    description,
    quantity,
    unit,
    unitPrice,
    advancePercent,
    creditPeriodDays,
    status,
    createdDay,
    verifiedDay,
    advancePaid = 0,
    creditPaid = 0,
    hsn = '5208',
    photos = [],
  }) => {
    const totalAmount = quantity * unitPrice;
    const advanceAmount = round2((totalAmount * advancePercent) / 100);
    const po = {
      id: `po_${num}`,
      poNumber: `PO-${num}`,
      sellerId,
      buyerId,
      description,
      quantity,
      unit,
      unitPrice,
      hsn,
      totalAmount,
      advancePercent,
      advanceAmount,
      advancePaid,
      creditAmount: round2(totalAmount - advanceAmount),
      creditPaid,
      creditPeriodDays,
      status,
      statusBeforeLate: null,
      createdAt: at(createdDay),
      verifiedAt: verifiedDay == null ? null : at(verifiedDay, 7),
      dueDate: verifiedDay == null ? null : dueAt(verifiedDay + creditPeriodDays),
      billPhotos: [],
      discountOffer: null,
      settlement: null,
      payments: [],
      timeline: [{ at: at(createdDay), text: `Purchase order created by ${name(sellerId)} and sent to ${name(buyerId)} for OTP verification` }],
    };
    const ctx = {
      ref: po.poNumber,
      date: po.createdAt,
      seller: name(sellerId),
      sellerGstin: gstin(sellerId),
      sellerCity: users.find((u) => u.id === sellerId).city,
      buyer: name(buyerId),
      buyerGstin: gstin(buyerId),
      buyerCity: users.find((u) => u.id === buyerId).city,
      description,
      quantity,
      unit,
      unitPrice,
      hsn,
      invoiceNo: `INV/26-27/${num}0`,
      challanNo: `DC/26-27/${num}5`,
    };
    if (photos.includes('invoice')) {
      po.billPhotos.push({ id: `img_${num}_1`, name: `GST-Invoice-${po.poNumber}.svg`, dataUrl: toSvgDataUrl(buildInvoiceSvg(ctx)) });
    }
    if (photos.includes('challan')) {
      po.billPhotos.push({ id: `img_${num}_2`, name: `Delivery-Challan-${po.poNumber}.svg`, dataUrl: toSvgDataUrl(buildChallanSvg(ctx)) });
    }
    if (verifiedDay != null) po.timeline.push({ at: at(verifiedDay, 7), text: `Buyer ${name(buyerId)} verified goods & PO with OTP` });
    if (advancePaid > 0) {
      po.payments.push({ id: `pay_seed_${num}`, purpose: 'PO_ADVANCE', amount: advancePaid, mode: 'RAZORPAY_TEST', at: at(verifiedDay, 8) });
      po.timeline.push({ at: at(verifiedDay, 8), text: `Part-advance of ${fmt(advancePaid)} paid via Razorpay` });
    }
    return po;
  };

  const pos = [
    // Historical, fully settled with a 1.5% early-payment discount.
    (() => {
      const po = makePO({
        num: 98,
        sellerId: 'u_charu',
        buyerId: 'u_bharath',
        description: 'Knitted Cotton T-Shirt Fabric',
        quantity: 1600,
        unit: 'm',
        unitPrice: 50,
        advancePercent: 20,
        creditPeriodDays: 30,
        status: 'SETTLED',
        createdDay: -41,
        verifiedDay: -40,
        advancePaid: 16000,
        creditPaid: 63040,
        photos: ['invoice'],
      });
      po.poNumber = 'PO-098';
      po.settlement = { via: 'RAZORPAY_DISCOUNT', discountPercent: 1.5, discountAmount: 960, paidAmount: 63040, at: at(-12) };
      po.timeline.push({ at: at(-12), text: 'Settled early at 1.5% discount (₹960 saved) via Razorpay' });
      return po;
    })(),
    // Settled via NBFC micro-loan → seeds the active loan below.
    (() => {
      const po = makePO({
        num: 99,
        sellerId: 'u_deepak',
        buyerId: 'u_aarav',
        description: 'Polyester Sewing Thread Cones',
        quantity: 2000,
        unit: 'cones',
        unitPrice: 50,
        advancePercent: 0,
        creditPeriodDays: 15,
        status: 'SETTLED_VIA_NBFC',
        createdDay: -24,
        verifiedDay: -23,
        hsn: '5508',
        photos: ['invoice', 'challan'],
      });
      po.poNumber = 'PO-099';
      po.settlement = {
        via: 'NBFC_MICRO_LOAN',
        recovery: false,
        discountPercent: 1,
        discountAmount: 1000,
        sellerReceived: 99000,
        lenderId: 'kaveri',
        lenderName: 'Kaveri Capital NBFC',
        loanId: 'loan_seed_1',
        at: at(-8),
      };
      po.timeline.push({ at: at(-8), text: 'Kaveri Capital NBFC paid ₹99,000 to Deepak Traders · 30-day micro-loan to Aarav Textiles' });
      return po;
    })(),
    // PO-101: Bharath → Aarav, due in 10 days (Aarav's outgoing payable)
    makePO({
      num: 101,
      sellerId: 'u_bharath',
      buyerId: 'u_aarav',
      description: 'Combed Cotton Yarn 40s Count',
      quantity: 2000,
      unit: 'kg',
      unitPrice: 100,
      advancePercent: 20,
      creditPeriodDays: 30,
      status: 'ACTIVE_CREDIT',
      createdDay: -21,
      verifiedDay: -20,
      advancePaid: 40000,
      hsn: '5205',
      photos: ['invoice', 'challan'],
    }),
    // PO-102: Aarav → Charu, due in 15 days (Aarav's incoming receivable → 5-day overlap)
    makePO({
      num: 102,
      sellerId: 'u_aarav',
      buyerId: 'u_charu',
      description: 'Grey Poplin Fabric 60" Width',
      quantity: 5000,
      unit: 'm',
      unitPrice: 50,
      advancePercent: 20,
      creditPeriodDays: 45,
      status: 'ACTIVE_CREDIT',
      createdDay: -31,
      verifiedDay: -30,
      advancePaid: 50000,
      photos: ['invoice'],
    }),
    // PO-103: Charu → Aarav, awaiting buyer OTP
    makePO({
      num: 103,
      sellerId: 'u_charu',
      buyerId: 'u_aarav',
      description: 'Ready-made Cotton Shirts (Assorted)',
      quantity: 400,
      unit: 'pcs',
      unitPrice: 300,
      advancePercent: 25,
      creditPeriodDays: 30,
      status: 'PENDING_OTP',
      createdDay: -1,
      verifiedDay: null,
      hsn: '6205',
      photos: ['invoice', 'challan'],
    }),
    // PO-104: Aarav → Deepak, 18 days past due → DEFAULTED
    makePO({
      num: 104,
      sellerId: 'u_aarav',
      buyerId: 'u_deepak',
      description: 'Printed Rayon Fabric (Floral)',
      quantity: 3000,
      unit: 'm',
      unitPrice: 50,
      advancePercent: 0,
      creditPeriodDays: 30,
      status: 'DEFAULTED',
      createdDay: -49,
      verifiedDay: -48,
      hsn: '5408',
      photos: ['invoice'],
    }),
  ];
  const po104 = pos.find((p) => p.id === 'po_104');
  po104.statusBeforeLate = 'ACTIVE_CREDIT';
  po104.timeline.push({ at: at(-17), text: 'Invoice marked overdue' });
  po104.timeline.push({ at: at(-2), text: 'Invoice marked DEFAULTED (16 days past due)' });

  const loans = [
    {
      id: 'loan_seed_1',
      loanNumber: 'LN-2001',
      type: 'MICRO_LOAN',
      borrowerId: 'u_aarav',
      payeeId: 'u_deepak',
      lenderId: 'kaveri',
      lenderName: 'Kaveri Capital NBFC',
      poId: 'po_99',
      poNumber: 'PO-099',
      linkedReceivablePoId: null,
      discountPercent: 1,
      principal: 100000,
      fee: 1000,
      disbursedAmount: 99000,
      tenureDays: 30,
      createdAt: at(-8),
      dueDate: dueAt(22),
      status: 'ACTIVE',
      repaidAt: null,
      repaidVia: null,
    },
  ];

  const n = (userId, d, type, title, message, extra = {}) => ({
    id: `ntf_seed_${userId}_${d}_${type}`,
    userId,
    type,
    title,
    message,
    poId: extra.poId || null,
    action: extra.action || null,
    read: !!extra.read,
    createdAt: at(d, extra.h ?? 6),
  });
  const notifications = [
    n('u_aarav', 0, 'OVERLAP', 'Cashflow overlap detected (5 days)', 'You pay Bharath Fabrics ₹1,60,000 in 10 days but Charu Garments pays you ₹2,00,000 in 15 days. Bridge the 5-day gap with an NBFC for 0.5–1%.', { action: { type: 'OPEN_OVERLAPS' }, h: 4 }),
    n('u_aarav', -1, 'PO_RECEIVED', 'New PO-103 from Charu Garments', 'Ready-made Cotton Shirts · ₹1,20,000 (25% advance, 30-day credit). Inspect the bill photos and verify with OTP 0000.', { poId: 'po_103', action: { type: 'OPEN_PO', poId: 'po_103' } }),
    n('u_aarav', -2, 'OVERDUE', 'PO-104 is DEFAULTED', 'Deepak Traders has not paid ₹1,50,000 (16 days past due). Offer a recovery discount or consult a recovery specialist for free.', { poId: 'po_104', action: { type: 'OPEN_PO', poId: 'po_104' } }),
    n('u_aarav', -8, 'LOAN', 'Micro-loan LN-2001 disbursed', 'Kaveri Capital NBFC paid ₹99,000 to Deepak Traders for PO-099. Repay ₹1,00,000 within 30 days.', { action: { type: 'OPEN_LOANS' }, read: true }),
    n('u_bharath', -20, 'PAYMENT', 'Part-advance received for PO-101', 'Aarav Textiles paid ₹40,000 advance via Razorpay. ₹1,60,000 is on 30-day trade credit.', { poId: 'po_101', read: true }),
    n('u_bharath', -12, 'PAYMENT', 'PO-098 settled at 1.5% discount', 'You paid Charu Garments ₹63,040 early and saved ₹960.', { poId: 'po_98', read: true }),
    n('u_bharath', 0, 'REMINDER', 'PO-101 receivable due in 10 days', 'Aarav Textiles owes ₹1,60,000. Offer an early-payment discount to get paid sooner.', { poId: 'po_101', action: { type: 'OPEN_PO', poId: 'po_101' } }),
    n('u_charu', -1, 'PO_SENT', 'PO-103 sent to Aarav Textiles', 'Waiting for buyer OTP verification. Bill and challan photos attached.', { poId: 'po_103' }),
    n('u_charu', 0, 'REMINDER', 'PO-102 payment due in 15 days', 'You owe Aarav Textiles ₹2,00,000. Pay early at a discount to save money.', { poId: 'po_102', action: { type: 'OPEN_PO', poId: 'po_102' } }),
    n('u_deepak', -2, 'OVERDUE', 'PO-104 payment DEFAULTED', 'You owe Aarav Textiles ₹1,50,000 (16+ days late). Use a 30-day Recovery Micro-Loan to settle now and protect your trust score.', { poId: 'po_104', action: { type: 'OPEN_PO', poId: 'po_104' } }),
    n('u_deepak', -8, 'PAYMENT', 'PO-099 paid by Kaveri Capital NBFC', 'You received ₹99,000 for PO-099 (1% discount) on behalf of Aarav Textiles.', { poId: 'po_99', read: true }),
  ];

  return {
    seq: 1000,
    poSeq: 104,
    loanSeq: 2001,
    clockOffsetDays: 0,
    seededAt: new Date().toISOString(),
    users,
    pos,
    loans,
    notifications,
    consultations: [],
    payments: [],
    orders: {},
  };
}

export function resetStore() {
  state = buildSeed();
  return state;
}

resetStore();
