import { Bell, RotateCcw, LogOut, LayoutDashboard, FileText, ArrowRightLeft, Landmark, Scale, CalendarClock } from 'lucide-react';
import { useApp } from '../lib/context.js';
import { formatDate } from '../lib/format.js';

export default function Navbar() {
  const { user, data, meta, tab, setTab, resetDemo, openNotifications, logout } = useApp();
  const unread = data.notifications.filter((n) => !n.read).length;
  const activeConsults = data.consultations.filter((c) => c.status !== 'CLOSED').length;
  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'pos', label: 'Purchase Orders', icon: FileText, count: data.kpis.pendingOtpCount },
    { id: 'overlaps', label: 'Overlap Bridge', icon: ArrowRightLeft, count: data.overlaps.length },
    { id: 'loans', label: 'Outstanding Loans', icon: Landmark, count: data.kpis.activeLoansCount },
    { id: 'recovery', label: 'Recovery Desk', icon: Scale, count: activeConsults },
  ];

  return (
    <header className="sticky top-0 z-30 bg-navy text-white shadow-lg shadow-navy/20">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <button type="button" onClick={() => setTab('dashboard')} className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="h-9 w-9 rounded-lg ring-1 ring-white/10" />
          <div className="text-left leading-tight">
            <div className="text-lg font-extrabold tracking-tight">
              Clear<span className="text-emerald-400">Setu</span>
            </div>
            <div className="hidden text-[10px] uppercase tracking-[0.18em] text-slate-400 sm:block">MSME Trade Credit Network</div>
          </div>
        </button>

        <div
          className="ml-2 hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300 md:flex"
          title="Demo clock — use 'Simulate 1 Day Forward' on the dashboard to move time"
        >
          <CalendarClock className="h-3.5 w-3.5 text-amber-400" />
          <span className="tabular-nums">{formatDate(meta.demoNow)}</span>
          {meta.clockOffsetDays > 0 && <span className="rounded-full bg-amber-500/20 px-1.5 font-semibold text-amber-300">Day +{meta.clockOffsetDays}</span>}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={resetDemo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-navy shadow-sm shadow-amber-500/30 hover:bg-amber-400"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="hidden sm:inline">Reset Demo</span>
          </button>
          <button type="button" onClick={openNotifications} className="relative rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white" aria-label={`Notifications (${unread} unread)`}>
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold tabular-nums text-white ring-2 ring-navy">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>
          <div className="hidden items-center gap-2 border-l border-white/10 pl-3 sm:flex">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500 text-sm font-bold text-navy">{user.businessName[0]}</div>
            <div className="leading-tight">
              <div className="text-sm font-semibold">{user.businessName}</div>
              <div className="text-[11px] text-slate-400">{user.ownerName}</div>
            </div>
          </div>
          <button type="button" onClick={logout} className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white" title="Log out / switch user" aria-label="Log out">
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </div>
      <nav className="border-t border-white/5 bg-navy-800/60">
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6 scrollbar-thin">
          {tabs.map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition ${
                tab === id ? 'border-emerald-400 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
              {count > 0 && <span className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${id === 'overlaps' ? 'bg-amber-500 text-navy' : 'bg-white/15 text-white'}`}>{count}</span>}
            </button>
          ))}
        </div>
      </nav>
    </header>
  );
}
