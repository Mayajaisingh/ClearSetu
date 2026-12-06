import { useMemo, useState } from 'react';
import { Upload, ImagePlus, X, Send, Calculator, BadgeCheck, Receipt, Truck } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { post } from '../lib/api.js';
import { formatINR, round2 } from '../lib/format.js';
import { SAMPLE_BILL_PRESETS } from '../../shared/sampleBills.js';
import { Button, Modal, Money } from './ui.jsx';

const UNITS = ['m', 'kg', 'pcs', 'bales', 'cones', 'rolls', 'units'];
const MAX_FILE_BYTES = 2.5 * 1024 * 1024;

const readFile = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error(`Could not read ${file.name}`));
    r.readAsDataURL(file);
  });

export default function CreatePOModal({ onClose }) {
  const { data, user, meta, run, toast, openPO } = useApp();
  const buyers = data.users.filter((u) => u.id !== user.id);
  const [form, setForm] = useState({
    buyerId: buyers[0]?.id || '',
    description: '',
    quantity: '',
    unit: 'm',
    unitPrice: '',
    hsn: '',
    advancePercent: 20,
    creditPeriodDays: 30,
  });
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const total = round2((Number(form.quantity) || 0) * (Number(form.unitPrice) || 0));
  const advance = round2((total * Number(form.advancePercent)) / 100);
  const credit = round2(total - advance);
  const buyer = buyers.find((b) => b.id === form.buyerId);
  const valid = form.buyerId && form.description.trim().length >= 3 && total >= 1000;

  const presetCtx = useMemo(
    () => ({
      ref: 'Draft',
      seller: user.businessName,
      sellerGstin: user.gstin,
      sellerCity: user.city,
      buyer: buyer?.businessName,
      buyerGstin: buyer?.gstin,
      buyerCity: buyer?.city,
      description: form.description || 'Cotton Fabric',
      quantity: Number(form.quantity) || 100,
      unit: form.unit,
      unitPrice: Number(form.unitPrice) || 100,
      hsn: form.hsn || '5208',
      invoiceNo: `INV/26-27/${Math.floor(1000 + Math.random() * 8999)}`,
      challanNo: `DC/26-27/${Math.floor(1000 + Math.random() * 8999)}`,
    }),
    [user, buyer, form]
  );

  async function onFiles(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const f of files) {
      if (!f.type.startsWith('image/')) {
        toast(`${f.name} is not an image`, 'error');
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        toast(`${f.name} is larger than 2.5 MB`, 'error');
        continue;
      }
      try {
        const dataUrl = await readFile(f);
        setPhotos((p) => (p.length >= 6 ? p : [...p, { key: Math.random(), name: f.name, dataUrl }]));
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  }

  function addPreset(preset) {
    if (photos.length >= 6) return toast('Maximum 6 photos per PO', 'error');
    const { name, dataUrl } = preset.build(presetCtx);
    setPhotos((p) => [...p, { key: Math.random(), name, dataUrl }]);
  }

  async function submit() {
    setBusy(true);
    const res = await run(
      () =>
        post('/pos', {
          ...form,
          quantity: Number(form.quantity),
          unitPrice: Number(form.unitPrice),
          advancePercent: Number(form.advancePercent),
          creditPeriodDays: Number(form.creditPeriodDays),
          billPhotos: photos.map(({ name, dataUrl }) => ({ name, dataUrl })),
        }),
      (r) => `${r.po.poNumber} sent to ${r.po.buyerName} — they must verify with OTP ${meta.demoOtp}`
    );
    setBusy(false);
    if (res?.po) {
      onClose();
      openPO(res.po.id);
    }
  }

  return (
    <Modal
      title="Create OTP-backed Purchase Order"
      subtitle={`You are the seller (${user.businessName}). The buyer verifies goods & PO with an OTP before credit starts.`}
      onClose={onClose}
      width="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {buyer && (
              <>
                {buyer.businessName} · Trust <b className="tabular-nums">{buyer.trustScore}</b> · Credit limit <b className="tabular-nums">{formatINR(buyer.creditLimit)}</b>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button icon={Send} loading={busy} disabled={!valid} onClick={submit}>
              Send PO for OTP Verification
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="buyer">Buyer</label>
            <select id="buyer" className="input" value={form.buyerId} onChange={set('buyerId')}>
              {buyers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.businessName} — {b.ownerName} · GSTIN {b.gstin} · Trust {b.trustScore}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="desc">Item description</label>
            <input id="desc" className="input" placeholder="e.g. Combed Cotton Yarn 40s Count" value={form.description} onChange={set('description')} maxLength={200} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-1">
              <label className="label" htmlFor="qty">Quantity</label>
              <input id="qty" type="number" min="0" className="input tabular-nums" placeholder="2000" value={form.quantity} onChange={set('quantity')} />
            </div>
            <div>
              <label className="label" htmlFor="unit">Unit</label>
              <select id="unit" className="input" value={form.unit} onChange={set('unit')}>
                {UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="price">Unit price (₹)</label>
              <input id="price" type="number" min="0" className="input tabular-nums" placeholder="100" value={form.unitPrice} onChange={set('unitPrice')} />
            </div>
            <div>
              <label className="label" htmlFor="hsn">HSN (opt.)</label>
              <input id="hsn" className="input" placeholder="5205" value={form.hsn} onChange={set('hsn')} maxLength={10} />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
            <span className="text-sm font-semibold text-slate-600">Total Amount</span>
            <Money value={total} className="text-xl font-extrabold text-navy" />
          </div>
          {total > 0 && total < 1000 && <div className="text-xs text-rose-600">Minimum PO value is ₹1,000.</div>}

          <div>
            <div className="label">Bill / Goods Photos ({photos.length}/6)</div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-emerald-400 hover:text-emerald-700">
                <Upload className="h-4 w-4" /> Upload images
                <input type="file" accept="image/*" multiple className="hidden" onChange={onFiles} />
              </label>
              {SAMPLE_BILL_PRESETS.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addPreset(p)}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  {i === 0 ? <Receipt className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
                  Attach {i === 0 ? 'Sample Bill' : 'Sample Challan Photo'}
                </button>
              ))}
            </div>
            {photos.length > 0 ? (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map((p) => (
                  <div key={p.key} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    <img src={p.dataUrl} alt={p.name} className="h-24 w-full object-cover object-top" />
                    <div className="truncate px-1.5 py-1 text-[10px] text-slate-500">{p.name}</div>
                    <button
                      type="button"
                      onClick={() => setPhotos((ps) => ps.filter((x) => x.key !== p.key))}
                      className="absolute right-1 top-1 rounded-full bg-navy/80 p-1 text-white opacity-0 transition group-hover:opacity-100"
                      aria-label={`Remove ${p.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
                <ImagePlus className="h-4 w-4" /> Attach the tax invoice, delivery challan or goods photos so the buyer can inspect before OTP.
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-navy">
              <Calculator className="h-4 w-4 text-emerald-600" /> Part-Advance + Credit Split
            </div>
            <div className="flex items-center justify-between">
              <label className="label !mb-0" htmlFor="adv">Advance %</label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="0"
                  max="80"
                  className="input w-20 py-1 text-right tabular-nums"
                  value={form.advancePercent}
                  onChange={(e) => set('advancePercent')(Math.min(80, Math.max(0, Number(e.target.value) || 0)))}
                />
                <span className="text-sm text-slate-500">%</span>
              </div>
            </div>
            <input id="adv" type="range" min="0" max="80" step="5" className="mt-2 w-full" value={form.advancePercent} onChange={(e) => set('advancePercent')(Number(e.target.value))} />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>0% (full credit)</span>
              <span>80% advance</span>
            </div>

            <div className="label mt-4">Credit Period</div>
            <div className="grid grid-cols-5 gap-1.5">
              {meta.creditPeriods.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => set('creditPeriodDays')(d)}
                  className={`rounded-lg border px-2 py-2 text-sm font-semibold tabular-nums transition ${
                    Number(form.creditPeriodDays) === d ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>

            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
              <div className="flex h-3 w-full">
                <div className="bg-emerald-500 transition-all" style={{ width: `${form.advancePercent}%` }} />
                <div className="flex-1 bg-sky-400" />
              </div>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="flex items-center gap-2 text-sm text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Advance Payable Now ({form.advancePercent}%)
                  </span>
                  <Money value={advance} className="font-bold text-navy" />
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="flex items-center gap-2 text-sm text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Trade Credit Balance ({100 - form.advancePercent}%)
                  </span>
                  <Money value={credit} className="font-bold text-navy" />
                </div>
                <div className="px-3 py-2 text-xs text-slate-500">Credit of {formatINR(credit)} is due {form.creditPeriodDays} days after the buyer verifies with OTP.</div>
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              The buyer receives this PO in-app, inspects the bill photos and confirms with an OTP (demo OTP <b>{meta.demoOtp}</b>). Only then does the trade credit become active and financeable.
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
