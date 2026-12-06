import { useState } from 'react';
import { LogIn, ShieldCheck, Zap, RotateCcw, KeyRound, User, Landmark, ArrowRightLeft, FileCheck2 } from 'lucide-react';
import { Button } from './ui.jsx';

const DEMO_ACCOUNTS = [
  { username: 'aarav_textiles', business: 'Aarav Textiles', owner: 'Aarav Sharma', score: 840, hint: 'Overlap bridge · OTP PO-103 · defaulted PO-104 recovery' },
  { username: 'bharath_fabrics', business: 'Bharath Fabrics', owner: 'Bharath Kumar', score: 790, hint: 'Seller on PO-101 · receives NBFC payout' },
  { username: 'charu_garments', business: 'Charu Garments', owner: 'Charu Priya', score: 880, hint: 'Buyer on PO-102 · seller on PO-103' },
  { username: 'deepak_traders', business: 'Deepak Traders', owner: 'Deepak Nair', score: 640, hint: 'Defaulted buyer on PO-104 · recovery micro-loan' },
];
const DEMO_PASSWORD = 'Pass@1234';

export default function Login({ onLogin, onReset }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);

  async function doLogin(u, p, key) {
    setError('');
    setBusy(key);
    try {
      await onLogin(u, p);
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  }

  return (
    <div className="min-h-screen bg-navy">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full bg-amber-500/10 blur-3xl" />
      </div>
      <div className="relative mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-16">
        <div className="text-white">
          <div className="flex items-center gap-3">
            <img src="/favicon.svg" alt="" className="h-11 w-11 rounded-xl ring-1 ring-white/10" />
            <div>
              <div className="text-2xl font-extrabold tracking-tight">
                Clear<span className="text-emerald-400">Setu</span>
              </div>
              <div className="text-xs uppercase tracking-[0.2em] text-slate-400">MSME Trade Credit & Invoice Clearing Network</div>
            </div>
          </div>
          <h1 className="mt-10 text-3xl font-extrabold leading-tight sm:text-4xl">
            Bridge every cashflow gap between <span className="text-emerald-400">Indian MSMEs</span> — without litigation.
          </h1>
          <p className="mt-4 max-w-xl text-slate-300">
            OTP-backed purchase orders with part-advance + credit split, dynamic discounting, 30-day NBFC micro-loans, a cashflow overlap engine and a fee-transparent recovery desk.
          </p>
          <div className="mt-8 grid max-w-xl gap-3 sm:grid-cols-2">
            {[
              [FileCheck2, 'OTP-verified POs', 'Bill photos + advance/credit split'],
              [Zap, 'Dynamic discounting', 'Pay today via Razorpay Test Mode'],
              [ArrowRightLeft, 'Overlap bridge', 'NBFC pays B while C pays A'],
              [Landmark, 'Recovery micro-loans', 'Even on overdue / defaulted bills'],
            ].map(([Icon, t, d]) => (
              <div key={t} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                <Icon className="mt-0.5 h-5 w-5 text-emerald-400" />
                <div>
                  <div className="text-sm font-semibold">{t}</div>
                  <div className="text-xs text-slate-400">{d}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          <form
            className="card p-6"
            onSubmit={(e) => {
              e.preventDefault();
              doLogin(username, password, 'form');
            }}
          >
            <h2 className="flex items-center gap-2 text-lg font-bold text-navy">
              <ShieldCheck className="h-5 w-5 text-emerald-500" /> Sign in to your MSME account
            </h2>
            <div className="mt-5 space-y-4">
              <div>
                <label className="label" htmlFor="username">Username</label>
                <div className="relative">
                  <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input id="username" className="input pl-9" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. aarav_textiles" autoComplete="username" />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="password">Password</label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input id="password" type="password" className="input pl-9" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
                </div>
              </div>
              {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
              <Button type="submit" className="w-full" size="lg" icon={LogIn} loading={busy === 'form'} disabled={!username || !password}>
                Sign in
              </Button>
            </div>
          </form>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-3 text-white">
              <div>
                <div className="font-bold">Demo Test Accounts</div>
                <div className="text-xs text-emerald-50">
                  All passwords: <code className="rounded bg-white/20 px-1.5 py-0.5 font-mono">{DEMO_PASSWORD}</code>
                </div>
              </div>
              <button type="button" onClick={onReset} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25">
                <RotateCcw className="h-3.5 w-3.5" /> Reset Demo
              </button>
            </div>
            <ul className="divide-y divide-slate-100">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.username} className="flex items-center gap-3 px-5 py-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">{a.business[0]}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                      {a.business}
                      <span className="rounded bg-slate-100 px-1.5 text-[10px] font-semibold tabular-nums text-slate-600">Trust {a.score}</span>
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {a.username} / {DEMO_PASSWORD}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">{a.hint}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="navy"
                    icon={Zap}
                    loading={busy === a.username}
                    onClick={() => {
                      setUsername(a.username);
                      setPassword(DEMO_PASSWORD);
                      doLogin(a.username, DEMO_PASSWORD, a.username);
                    }}
                  >
                    1-Click Fill & Login
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
