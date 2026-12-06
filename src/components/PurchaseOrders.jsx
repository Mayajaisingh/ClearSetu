import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { OPEN_STATUSES, LATE_STATUSES } from '../lib/format.js';
import { Button } from './ui.jsx';
import POTable from './POTable.jsx';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'receivable', label: 'Receivables' },
  { id: 'payable', label: 'Payables' },
  { id: 'pending', label: 'Pending OTP' },
  { id: 'open', label: 'Active credit' },
  { id: 'late', label: 'Overdue / Defaulted' },
  { id: 'closed', label: 'Settled' },
];

export default function PurchaseOrders() {
  const { data, user, openCreate } = useApp();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');

  const pos = useMemo(() => {
    const term = q.trim().toLowerCase();
    return data.pos.filter((p) => {
      const match =
        filter === 'all' ||
        (filter === 'receivable' && p.sellerId === user.id) ||
        (filter === 'payable' && p.buyerId === user.id) ||
        (filter === 'pending' && p.status === 'PENDING_OTP') ||
        (filter === 'open' && OPEN_STATUSES.includes(p.status) && !LATE_STATUSES.includes(p.status)) ||
        (filter === 'late' && LATE_STATUSES.includes(p.status)) ||
        (filter === 'closed' && ['SETTLED', 'SETTLED_VIA_NBFC'].includes(p.status));
      if (!match) return false;
      if (!term) return true;
      return [p.poNumber, p.description, p.sellerName, p.buyerName].some((s) => s?.toLowerCase().includes(term));
    });
  }, [data.pos, filter, q, user.id]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-navy">Purchase Orders</h1>
          <p className="text-sm text-slate-500">OTP-backed POs with part-advance + trade credit split, bill photos and settlement options.</p>
        </div>
        <Button icon={Plus} onClick={openCreate}>
          Create OTP Purchase Order
        </Button>
      </div>
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${filter === f.id ? 'bg-navy text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {f.label}
            </button>
          ))}
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="Search PO, item, party…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <POTable pos={pos} emptyText="No purchase orders match this filter." />
      </div>
    </div>
  );
}
