import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, Loader2 } from 'lucide-react';
import { api, post, setToken, getToken } from './lib/api.js';
import { AppContext } from './lib/context.js';
import Login from './components/Login.jsx';
import Navbar from './components/Navbar.jsx';
import Dashboard from './components/Dashboard.jsx';
import PurchaseOrders from './components/PurchaseOrders.jsx';
import OverlapBridge from './components/OverlapBridge.jsx';
import LoansTab from './components/LoansTab.jsx';
import RecoveryDesk from './components/RecoveryDesk.jsx';
import PODetailModal from './components/PODetailModal.jsx';
import CreatePOModal from './components/CreatePOModal.jsx';
import NotificationsPanel from './components/NotificationsPanel.jsx';
import PaymentSimulator from './components/PaymentSimulator.jsx';

function Toasts({ toasts, dismiss }) {
  const styles = {
    success: ['border-emerald-200 bg-emerald-50 text-emerald-900', CheckCircle2, 'text-emerald-600'],
    error: ['border-rose-200 bg-rose-50 text-rose-900', AlertTriangle, 'text-rose-600'],
    info: ['border-sky-200 bg-sky-50 text-sky-900', Info, 'text-sky-600'],
  };
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((t) => {
        const [cls, Icon, iconCls] = styles[t.type] || styles.info;
        return (
          <div key={t.id} className={`pointer-events-auto flex items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg animate-pop-in ${cls}`}>
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
            <div className="flex-1">{t.message}</div>
            <button type="button" onClick={() => dismiss(t.id)} className="opacity-50 hover:opacity-100" aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('dashboard');
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);
  const [openPoId, setOpenPoId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [consultId, setConsultId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [simulator, setSimulator] = useState(null);
  const pendingPayParam = useRef(new URLSearchParams(window.location.search).get('pay'));

  const dismissToast = useCallback((id) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (message, type = 'success') => {
      const id = Math.random().toString(36).slice(2);
      setToasts((ts) => [...ts.slice(-3), { id, message, type }]);
      setTimeout(() => dismissToast(id), type === 'error' ? 6000 : 4500);
    },
    [dismissToast]
  );

  const logout = useCallback(() => {
    setToken(null);
    setData(null);
    setOpenPoId(null);
    setCreateOpen(false);
    setNotifOpen(false);
    setConsultId(null);
    setTab('dashboard');
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await api('/state');
      setData(s);
      return s;
    } catch (err) {
      if (err.status === 401) logout();
      throw err;
    }
  }, [logout]);

  // Boot: restore session if a token exists.
  useEffect(() => {
    if (!getToken()) {
      setBooting(false);
      return;
    }
    refresh()
      .catch(() => {})
      .finally(() => setBooting(false));
  }, [refresh]);

  // Light polling so actions taken by other demo users appear without reload.
  const loggedIn = !!data?.user;
  useEffect(() => {
    if (!loggedIn) return undefined;
    const t = setInterval(() => refresh().catch(() => {}), 8000);
    return () => clearInterval(t);
  }, [loggedIn, refresh]);

  // Handle ?pay=<poId> payment links sent via "Collect Payment".
  useEffect(() => {
    const poId = pendingPayParam.current;
    if (!loggedIn || !poId) return;
    pendingPayParam.current = null;
    window.history.replaceState({}, '', window.location.pathname);
    if (data.pos.some((p) => p.id === poId)) {
      setOpenPoId(poId);
      toast('Payment link opened — review the invoice and pay via Razorpay.', 'info');
    }
  }, [loggedIn, data, toast]);

  const login = useCallback(
    async (username, password) => {
      const res = await post('/login', { username, password });
      setToken(res.token);
      setTab('dashboard');
      setOpenPoId(null);
      setConsultId(null);
      await refresh();
      toast(`Welcome, ${res.user.ownerName} (${res.user.businessName})`);
    },
    [refresh, toast]
  );

  /** Runs an async action with uniform error toasts + state refresh. */
  const run = useCallback(
    async (fn, successMessage) => {
      try {
        const result = await fn();
        await refresh().catch(() => {});
        if (successMessage) toast(typeof successMessage === 'function' ? successMessage(result) : successMessage);
        return result;
      } catch (err) {
        toast(err.message || 'Something went wrong', 'error');
        return undefined;
      }
    },
    [refresh, toast]
  );

  const resetDemo = useCallback(async () => {
    if (!window.confirm('Reset all demo data to the original seed scenario?')) return;
    try {
      await post('/reset-demo');
      setOpenPoId(null);
      setCreateOpen(false);
      setConsultId(null);
      if (getToken()) await refresh().catch(() => {});
      toast('Demo data restored to the initial seed scenario');
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [refresh, toast]);

  /**
   * Razorpay Test Mode checkout with automatic fallback to the built-in simulator.
   * Resolves with the verify response, or undefined if cancelled / failed.
   */
  const pay = useCallback(
    async ({ purpose, refId, amount, discountPercent }) => {
      try {
        const order = await post('/payments/create-order', {
          purpose,
          refId,
          amount,
          discountPercent,
          preferSimulator: typeof window.Razorpay !== 'function',
        });
        const result = await new Promise((resolve, reject) => {
          if (order.mode === 'razorpay' && typeof window.Razorpay === 'function') {
            const rzp = new window.Razorpay({
              key: order.keyId,
              amount: order.amountPaise,
              currency: order.currency,
              order_id: order.orderId,
              name: 'ClearSetu',
              description: order.description,
              prefill: order.prefill,
              notes: { purpose, refId },
              theme: { color: '#10B981' },
              handler: (resp) => resolve(resp),
              modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
            });
            rzp.on('payment.failed', (resp) => reject(new Error(resp?.error?.description || 'Payment failed')));
            rzp.open();
          } else {
            setSimulator({ order, resolve, reject });
          }
        });
        setSimulator(null);
        const verified = await post('/payments/verify', {
          orderId: result.razorpay_order_id || order.orderId,
          paymentId: result.razorpay_payment_id,
          signature: result.razorpay_signature,
        });
        await refresh().catch(() => {});
        toast(`Payment of ₹${Number(order.amount).toLocaleString('en-IN')} successful · ${verified.paymentId}`);
        return verified;
      } catch (err) {
        setSimulator(null);
        toast(err.message || 'Payment failed', err.message === 'Payment cancelled' ? 'info' : 'error');
        return undefined;
      }
    },
    [refresh, toast]
  );

  const advanceDay = useCallback(
    () => run(() => post('/demo/advance-day', { days: 1 }), (r) => `Demo clock moved forward → Day +${r.clockOffsetDays}`),
    [run]
  );

  const openConsult = useCallback((id) => {
    setConsultId(id);
    setOpenPoId(null);
    setTab('recovery');
  }, []);

  const ctx = useMemo(
    () =>
      data && {
        data,
        user: data.user,
        meta: data.meta,
        refresh,
        toast,
        run,
        pay,
        tab,
        setTab,
        openPO: setOpenPoId,
        openCreate: () => setCreateOpen(true),
        openConsult,
        consultId,
        setConsultId,
        resetDemo,
        advanceDay,
        openNotifications: () => setNotifOpen(true),
        logout,
        userName: (id) => data.users.find((u) => u.id === id)?.businessName || id,
      },
    [data, refresh, toast, run, pay, tab, openConsult, consultId, resetDemo, advanceDay, logout]
  );

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy text-slate-300">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading ClearSetu…
      </div>
    );
  }

  if (!ctx) {
    return (
      <>
        <Login onLogin={login} onReset={resetDemo} />
        <Toasts toasts={toasts} dismiss={dismissToast} />
      </>
    );
  }

  return (
    <AppContext.Provider value={ctx}>
      <div className="min-h-screen bg-slate-50">
        <Navbar />
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          {tab === 'dashboard' && <Dashboard />}
          {tab === 'pos' && <PurchaseOrders />}
          {tab === 'overlaps' && <OverlapBridge />}
          {tab === 'loans' && <LoansTab />}
          {tab === 'recovery' && <RecoveryDesk />}
        </main>
        <footer className="mx-auto max-w-7xl px-6 pb-8 text-center text-xs text-slate-400">
          ClearSetu MVP · In-memory demo data · Payments in Razorpay Test Mode{ctx.meta.paymentMode === 'simulator' ? ' (built-in simulator)' : ''} · No real money moves
        </footer>
        {openPoId && <PODetailModal poId={openPoId} onClose={() => setOpenPoId(null)} />}
        {createOpen && <CreatePOModal onClose={() => setCreateOpen(false)} />}
        <NotificationsPanel open={notifOpen} onClose={() => setNotifOpen(false)} />
        {simulator && (
          <PaymentSimulator
            order={simulator.order}
            onSuccess={(resp) => simulator.resolve(resp)}
            onCancel={() => simulator.reject(new Error('Payment cancelled'))}
            onFailure={() => simulator.reject(new Error('Payment failed (simulated decline)'))}
          />
        )}
        <Toasts toasts={toasts} dismiss={dismissToast} />
      </div>
    </AppContext.Provider>
  );
}
