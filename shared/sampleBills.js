// Generates realistic-looking demo bill / challan images as SVG data URLs.
// Shared by the server (seed data) and the client ("Attach Sample Bill" presets).

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const inr = (n) => {
  const v = Math.round(Number(n) || 0);
  const s = String(Math.abs(v));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (v < 0 ? '-' : '') + 'Rs. ' + (rest ? rest + ',' + last3 : last3);
};

const fmtDate = (d) => {
  const dt = d ? new Date(d) : new Date();
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const toSvgDataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export function buildInvoiceSvg({
  invoiceNo = 'INV/24-25/0417',
  date,
  seller = 'Charu Garments',
  sellerGstin = '33AABCC9012H1Z9',
  sellerCity = 'Coimbatore, Tamil Nadu',
  buyer = 'Aarav Textiles',
  buyerGstin = '33AABCA1234F1Z5',
  buyerCity = 'Tiruppur, Tamil Nadu',
  description = 'Ready-made Cotton Shirts (Assorted)',
  quantity = 400,
  unit = 'pcs',
  unitPrice = 300,
  hsn = '6205',
} = {}) {
  const total = Number(quantity) * Number(unitPrice);
  const taxable = total / 1.05;
  const gstHalf = (total - taxable) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="780" viewBox="0 0 600 780" font-family="Helvetica, Arial, sans-serif">
  <rect width="600" height="780" fill="#fffdf7"/>
  <rect x="0" y="0" width="600" height="96" fill="#0F172A"/>
  <text x="32" y="44" fill="#ffffff" font-size="24" font-weight="700">${esc(seller)}</text>
  <text x="32" y="68" fill="#94a3b8" font-size="12">${esc(sellerCity)} · GSTIN ${esc(sellerGstin)}</text>
  <text x="568" y="44" fill="#10B981" font-size="18" font-weight="700" text-anchor="end">TAX INVOICE</text>
  <text x="568" y="68" fill="#cbd5e1" font-size="11" text-anchor="end">Original for Recipient</text>
  <text x="32" y="130" fill="#64748b" font-size="11">INVOICE NO.</text>
  <text x="32" y="148" fill="#0F172A" font-size="14" font-weight="700">${esc(invoiceNo)}</text>
  <text x="250" y="130" fill="#64748b" font-size="11">DATE</text>
  <text x="250" y="148" fill="#0F172A" font-size="14" font-weight="700">${esc(fmtDate(date))}</text>
  <text x="420" y="130" fill="#64748b" font-size="11">PLACE OF SUPPLY</text>
  <text x="420" y="148" fill="#0F172A" font-size="14" font-weight="700">Tamil Nadu (33)</text>
  <rect x="32" y="170" width="536" height="78" rx="8" fill="#f1f5f9"/>
  <text x="48" y="194" fill="#64748b" font-size="11">BILL TO</text>
  <text x="48" y="216" fill="#0F172A" font-size="16" font-weight="700">${esc(buyer)}</text>
  <text x="48" y="236" fill="#334155" font-size="12">${esc(buyerCity)} · GSTIN ${esc(buyerGstin)}</text>
  <rect x="32" y="270" width="536" height="32" fill="#0F172A"/>
  <text x="44" y="291" fill="#fff" font-size="12" font-weight="700">Description</text>
  <text x="300" y="291" fill="#fff" font-size="12" font-weight="700">HSN</text>
  <text x="370" y="291" fill="#fff" font-size="12" font-weight="700">Qty</text>
  <text x="440" y="291" fill="#fff" font-size="12" font-weight="700">Rate</text>
  <text x="556" y="291" fill="#fff" font-size="12" font-weight="700" text-anchor="end">Amount</text>
  <text x="44" y="330" fill="#0F172A" font-size="13">${esc(String(description).slice(0, 34))}</text>
  <text x="300" y="330" fill="#0F172A" font-size="13">${esc(hsn)}</text>
  <text x="370" y="330" fill="#0F172A" font-size="13">${esc(quantity)} ${esc(unit)}</text>
  <text x="440" y="330" fill="#0F172A" font-size="13">${esc(inr(unitPrice))}</text>
  <text x="556" y="330" fill="#0F172A" font-size="13" text-anchor="end">${esc(inr(total))}</text>
  <line x1="32" y1="350" x2="568" y2="350" stroke="#e2e8f0"/>
  <text x="400" y="390" fill="#475569" font-size="12">Taxable Value</text>
  <text x="556" y="390" fill="#0F172A" font-size="12" text-anchor="end">${esc(inr(taxable))}</text>
  <text x="400" y="412" fill="#475569" font-size="12">CGST @ 2.5%</text>
  <text x="556" y="412" fill="#0F172A" font-size="12" text-anchor="end">${esc(inr(gstHalf))}</text>
  <text x="400" y="434" fill="#475569" font-size="12">SGST @ 2.5%</text>
  <text x="556" y="434" fill="#0F172A" font-size="12" text-anchor="end">${esc(inr(gstHalf))}</text>
  <rect x="390" y="448" width="178" height="40" rx="6" fill="#10B981"/>
  <text x="400" y="474" fill="#fff" font-size="13" font-weight="700">GRAND TOTAL</text>
  <text x="558" y="474" fill="#fff" font-size="14" font-weight="700" text-anchor="end">${esc(inr(total))}</text>
  <text x="32" y="400" fill="#64748b" font-size="11">Payment terms: Part-advance + trade credit</text>
  <text x="32" y="420" fill="#64748b" font-size="11">via ClearSetu OTP-backed Purchase Order</text>
  <text x="32" y="440" fill="#64748b" font-size="11">Bank: Indian Bank, Coimbatore Main · IFSC IDIB000C001</text>
  <g transform="translate(80 600) rotate(-12)">
    <circle r="54" fill="none" stroke="#F59E0B" stroke-width="3"/>
    <circle r="44" fill="none" stroke="#F59E0B" stroke-width="1.5"/>
    <text y="-6" fill="#F59E0B" font-size="11" font-weight="700" text-anchor="middle">GOODS</text>
    <text y="10" fill="#F59E0B" font-size="11" font-weight="700" text-anchor="middle">DISPATCHED</text>
  </g>
  <path d="M410 640 c 20 -30, 40 20, 60 -10 s 30 10, 50 -15" fill="none" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="400" y1="660" x2="568" y2="660" stroke="#94a3b8"/>
  <text x="484" y="680" fill="#64748b" font-size="11" text-anchor="middle">Authorised Signatory</text>
  <text x="300" y="750" fill="#94a3b8" font-size="10" text-anchor="middle">This is a computer generated demo invoice for ClearSetu MVP · Not a real tax document</text>
</svg>`;
}

export function buildChallanSvg({
  challanNo = 'DC/24-25/0932',
  date,
  seller = 'Charu Garments',
  buyer = 'Aarav Textiles',
  description = 'Ready-made Cotton Shirts (Assorted)',
  quantity = 400,
  unit = 'pcs',
  vehicle = 'TN 37 BX 4521',
  packages = 8,
} = {}) {
  const bales = Array.from({ length: Math.min(Number(packages) || 6, 8) }, (_, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 70 + col * 118;
    const y = 300 + row * 92;
    return `<g transform="translate(${x} ${y})">
      <rect width="100" height="74" rx="8" fill="#d6b88a" stroke="#a16207" stroke-width="2"/>
      <line x1="0" y1="24" x2="100" y2="24" stroke="#a16207" stroke-width="2"/>
      <line x1="0" y1="50" x2="100" y2="50" stroke="#a16207" stroke-width="2"/>
      <rect x="30" y="30" width="40" height="14" fill="#fff" opacity=".85"/>
      <text x="50" y="41" font-size="9" text-anchor="middle" fill="#0F172A">BALE ${i + 1}</text>
    </g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="780" viewBox="0 0 600 780" font-family="Helvetica, Arial, sans-serif">
  <rect width="600" height="780" fill="#f8fafc"/>
  <rect x="0" y="0" width="600" height="86" fill="#10B981"/>
  <text x="32" y="42" fill="#fff" font-size="22" font-weight="700">DELIVERY CHALLAN</text>
  <text x="32" y="66" fill="#ecfdf5" font-size="12">Goods dispatched against ClearSetu OTP Purchase Order</text>
  <text x="568" y="42" fill="#fff" font-size="14" font-weight="700" text-anchor="end">${esc(challanNo)}</text>
  <text x="568" y="66" fill="#ecfdf5" font-size="12" text-anchor="end">${esc(fmtDate(date))}</text>
  <text x="32" y="122" fill="#64748b" font-size="11">CONSIGNOR</text>
  <text x="32" y="142" fill="#0F172A" font-size="15" font-weight="700">${esc(seller)}</text>
  <text x="320" y="122" fill="#64748b" font-size="11">CONSIGNEE</text>
  <text x="320" y="142" fill="#0F172A" font-size="15" font-weight="700">${esc(buyer)}</text>
  <rect x="32" y="166" width="536" height="96" rx="8" fill="#fff" stroke="#e2e8f0"/>
  <text x="48" y="192" fill="#64748b" font-size="11">GOODS</text>
  <text x="48" y="212" fill="#0F172A" font-size="14" font-weight="700">${esc(String(description).slice(0, 48))}</text>
  <text x="48" y="240" fill="#334155" font-size="12">Quantity: ${esc(quantity)} ${esc(unit)} · Packages: ${esc(packages)} bales</text>
  <text x="400" y="240" fill="#334155" font-size="12">Vehicle: ${esc(vehicle)}</text>
  <rect x="50" y="284" width="500" height="210" rx="12" fill="#e2e8f0"/>
  ${bales}
  <text x="300" y="520" fill="#64748b" font-size="11" text-anchor="middle">Photo: packed goods at loading bay (demo illustration)</text>
  <g transform="translate(32 560)">
    <rect width="536" height="120" rx="8" fill="#fff" stroke="#e2e8f0"/>
    <text x="16" y="28" fill="#64748b" font-size="11">RECEIVED IN GOOD CONDITION</text>
    <path d="M30 80 c 18 -28, 36 18, 54 -8 s 28 8, 44 -12" fill="none" stroke="#1e3a8a" stroke-width="2"/>
    <line x1="16" y1="96" x2="200" y2="96" stroke="#94a3b8"/>
    <text x="16" y="112" fill="#64748b" font-size="10">Receiver signature</text>
    <line x1="330" y1="96" x2="520" y2="96" stroke="#94a3b8"/>
    <text x="330" y="112" fill="#64748b" font-size="10">Transporter: KPN Logistics</text>
  </g>
  <text x="300" y="750" fill="#94a3b8" font-size="10" text-anchor="middle">Demo delivery challan for ClearSetu MVP · Not a real document</text>
</svg>`;
}

export const SAMPLE_BILL_PRESETS = [
  {
    id: 'gst-invoice',
    label: 'Sample GST Tax Invoice',
    build: (ctx = {}) => ({
      name: `GST-Invoice-${ctx.ref || 'demo'}.svg`,
      dataUrl: toSvgDataUrl(buildInvoiceSvg(ctx)),
    }),
  },
  {
    id: 'delivery-challan',
    label: 'Sample Delivery Challan + Goods Photo',
    build: (ctx = {}) => ({
      name: `Delivery-Challan-${ctx.ref || 'demo'}.svg`,
      dataUrl: toSvgDataUrl(buildChallanSvg(ctx)),
    }),
  },
];
