import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  BarChart3,
  Bot,
  ChartNoAxesCombined,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  LayoutDashboard,
  MoreHorizontal,
  PiggyBank,
  Plus,
  ReceiptText,
  Settings,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import { useAuth } from '../context/AuthContext'
import { getMonthStats } from '../lib/finance'
import { mad, num } from '../lib/format'
import { monthLabel } from '../lib/date'
import { MonthPicker } from './MonthPicker'
import { BrandMark } from './BrandMark'
import { TransactionForm } from './TransactionForm'
import { Modal } from './Primitives'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
  { to: '/transactions', label: 'Transactions', icon: ReceiptText, group: 'Overview' },
  { to: '/budget', label: 'Monthly Budget', icon: ChartNoAxesCombined, group: 'Overview' },
  { to: '/debts', label: 'Debts & Credits', icon: CreditCard, group: 'Money' },
  { to: '/savings', label: 'Savings', icon: PiggyBank, group: 'Money' },
  { to: '/reports', label: 'Monthly Reports', icon: BarChart3, group: 'Insights' },
  { to: '/analyst', label: 'AI Financial Analyst', icon: Bot, group: 'Insights' },
  { to: '/settings', label: 'Settings', icon: Settings, group: 'System' },
]

const GROUPS = ['Overview', 'Money', 'Insights', 'System']

function navClass(active: boolean) {
  return `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
    active
      ? 'bg-emerald-500/10 text-emerald-300 shadow-[inset_0_0_0_1px_rgba(16,185,129,.15)]'
      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
  }`
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.07] bg-ink-850 shadow-[0_6px_20px_-8px_rgba(16,185,129,.55)]">
        <BrandMark size={27} />
      </div>
      <div className={`leading-tight ${compact ? 'hidden sm:block' : ''}`}>
        <p className="text-[15px] font-bold tracking-tight text-slate-50">Bilal<span className="text-emerald-400">.</span></p>
        <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-500">Finance</p>
      </div>
    </div>
  )
}

function Toasts() {
  const { toasts, dismissToast } = useFinance()
  if (toasts.length === 0) return null
  return (
    <div className="pointer-events-none fixed right-3 top-3 z-[200] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2">
      {toasts.map((toast) => {
        const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertCircle : Info
        return (
          <button
            key={toast.id}
            onClick={() => dismissToast(toast.id)}
            className="pointer-events-auto flex animate-rise items-start gap-3 rounded-xl border border-white/10 bg-ink-800/95 px-4 py-3 text-left text-sm text-slate-200 shadow-xl backdrop-blur"
          >
            <Icon size={17} className={toast.tone === 'success' ? 'text-emerald-400' : toast.tone === 'error' ? 'text-red-400' : 'text-sky-400'} />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <X size={14} className="mt-0.5 text-slate-500" />
          </button>
        )
      })}
    </div>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const { data, selectedMonth, syncStatus } = useFinance()
  const { user } = useAuth()
  const [quickAdd, setQuickAdd] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const stats = getMonthStats(data, selectedMonth)

  return (
    <div className="min-h-screen w-full">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-white/[0.07] bg-ink-900/80 backdrop-blur-xl lg:flex">
        <div className="px-6 py-6"><Brand /></div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
          {GROUPS.map((group) => (
            <div key={group}>
              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">{group}</p>
              <div className="space-y-1">
                {NAV.filter((n) => n.group === group).map(({ to, label, icon: Icon }) => (
                  <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => navClass(isActive)}>
                    <Icon size={17} strokeWidth={1.9} />
                    <span className="flex-1">{label}</span>
                    {location.pathname === to && <ChevronRight size={14} className="opacity-60" />}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="m-3 rounded-xl border border-white/[0.07] bg-gradient-to-br from-ink-800 to-ink-850 p-4">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">{monthLabel(selectedMonth)} · left</p>
          <p className={`mt-1.5 text-lg font-bold ${stats.remaining >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {mad(stats.remaining)}
          </p>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, stats.income > 0 ? (stats.remaining / stats.income) * 100 : 0))}%` }}
            />
          </div>
        </div>
        <div className="px-6 pb-5 text-[10px] text-slate-600">
          <p className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${syncStatus === 'saved' ? 'bg-emerald-400' : syncStatus === 'saving' || syncStatus === 'loading' ? 'bg-amber-400 animate-pulse' : syncStatus === 'error' ? 'bg-red-400' : 'bg-slate-500'}`} />
            {syncStatus === 'saved'
              ? 'Saved'
              : syncStatus === 'saving'
                ? 'Saving…'
                : syncStatus === 'loading'
                  ? 'Loading…'
                  : syncStatus === 'error'
                    ? 'Sync error'
                    : 'Local only'}
          </p>
          {user?.email && <p className="mt-1 truncate">{user.email}</p>}
        </div>
      </aside>

      {/* Main column */}
      <div className="w-full lg:pl-[248px]">
        <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-7 lg:px-9">
            <div className="min-w-0 lg:hidden"><Brand compact /></div>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 lg:justify-between">
              <div className="hidden items-center gap-2 lg:flex">
                <span className="text-xs text-slate-500">Tracking period</span>
              </div>
              <div className="flex items-center gap-2">
                <NavLink
                  to="/settings"
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-[11px] text-slate-400 transition hover:bg-white/[0.06] lg:hidden"
                  title="Cloud sync status"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${syncStatus === 'saved' ? 'bg-emerald-400' : syncStatus === 'saving' || syncStatus === 'loading' ? 'bg-amber-400 animate-pulse' : syncStatus === 'error' ? 'bg-red-400' : 'bg-slate-500'}`} />
                  <span className="hidden sm:inline">
                    {syncStatus === 'saved' ? 'Saved' : syncStatus === 'saving' ? 'Saving…' : syncStatus === 'loading' ? 'Loading…' : syncStatus === 'error' ? 'Sync error' : 'Local'}
                  </span>
                </NavLink>
                <MonthPicker />
                <button className="btn-primary hidden sm:inline-flex" onClick={() => setQuickAdd(true)}>
                  <Plus size={16} /> New transaction
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 pb-28 pt-4 sm:px-7 sm:pt-6 lg:px-9 lg:pb-14">
          <div key={location.pathname} className="animate-fade">{children}</div>
        </main>
      </div>

      {/* Mobile FAB */}
      <button
        onClick={() => setQuickAdd(true)}
        className="fixed bottom-[84px] right-4 z-30 flex items-center justify-center rounded-2xl bg-emerald-500 p-3.5 text-ink-950 shadow-[0_10px_30px_-8px_rgba(16,185,129,.8)] transition active:scale-95 lg:hidden"
        style={{ height: 52, width: 52 }}
        aria-label="Add transaction"
      >
        <Plus size={22} strokeWidth={2.6} />
      </button>

      {/* Mobile bottom navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-white/[0.08] bg-ink-900/95 px-1 pt-1.5 backdrop-blur-xl lg:hidden">
        {[NAV[0], NAV[1], NAV[3], NAV[4]].map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `flex min-w-0 flex-1 flex-col items-center gap-1 py-1 text-[10px] font-medium ${isActive ? 'text-emerald-400' : 'text-slate-500'}`}>
            <Icon size={19} />
            <span className="w-full truncate text-center">{label === 'Debts & Credits' ? 'Debts' : label === 'Monthly Budget' ? 'Budget' : label}</span>
          </NavLink>
        ))}
        <button onClick={() => setMoreOpen(true)} className={`flex min-w-0 flex-1 flex-col items-center gap-1 py-1 text-[10px] font-medium ${['/budget', '/reports', '/analyst', '/settings'].includes(location.pathname) ? 'text-emerald-400' : 'text-slate-500'}`}>
          <MoreHorizontal size={19} />
          <span className="w-full truncate text-center">More</span>
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="All pages" description="Everything in one place">
        <div className="grid grid-cols-2 gap-2">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setMoreOpen(false)} className={({ isActive }) => navClass(isActive)}>
              <Icon size={17} />
              <span className="flex-1 text-xs">{label}</span>
            </NavLink>
          ))}
        </div>
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-xs text-slate-400">
          <CircleDollarSign size={16} className="text-emerald-400" />
          {num(data.transactions.length)} recorded transactions · synced to your secure cloud account
        </div>
      </Modal>

      {syncStatus === 'loading' && (
        <div className="fixed inset-0 z-[150] flex flex-col items-center justify-center gap-3 bg-ink-950/85 backdrop-blur-sm">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-emerald-500/25 border-t-emerald-400" />
          <p className="text-sm text-slate-400">Loading your saved data…</p>
        </div>
      )}

      <TransactionForm open={quickAdd} onClose={() => setQuickAdd(false)} />
      <Toasts />
    </div>
  )
}
