import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CreditCard,
  PiggyBank,
  Plus,
  ReceiptText,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import {
  getMonthStats,
  monthComparison,
  totalAccumulatedSavings,
  totalDebtRemaining,
  trendData,
} from '../lib/finance'
import { mad, num, pct, signed } from '../lib/format'
import { monthLabel } from '../lib/date'
import { Card, CardHeader, EmptyState, PageHeader, ProgressBar, StatCard } from '../components/Primitives'
import { CategoryPieChart, SpendingTrendChart } from '../components/Charts'
import { TransactionForm } from '../components/TransactionForm'
import { TransactionList } from '../components/TransactionList'

function Delta({ value, inverse = false }: { value: number | null; inverse?: boolean }) {
  if (value === null) return <span className="text-xs text-slate-500">No previous data</span>
  const good = inverse ? value < 0 : value > 0
  const Icon = value > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${value === 0 ? 'text-slate-400' : good ? 'text-emerald-400' : 'text-red-400'}`}>
      <Icon size={14} /> {pct(Math.abs(value), 1)}
    </span>
  )
}

export function Dashboard() {
  const { data, selectedMonth } = useFinance()
  const [quickAdd, setQuickAdd] = useState(false)
  const stats = getMonthStats(data, selectedMonth)
  const comparison = monthComparison(data, selectedMonth)
  const trend = trendData(data, selectedMonth, 6)
  const recent = data.transactions
    .filter((t) => t.date.startsWith(selectedMonth))
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))
    .slice(0, 5)
  const accumulated = totalAccumulatedSavings(data)
  const debtLeft = totalDebtRemaining(data)
  const budgetUsed = stats.budgetTotal > 0 ? (stats.expenses / stats.budgetTotal) * 100 : 0
  const savingsUsed = stats.savingsGoal > 0 ? (stats.savings / stats.savingsGoal) * 100 : 0

  return (
    <>
      <PageHeader
        eyebrow={`${monthLabel(selectedMonth)} overview`}
        title="Your money, clearly."
        description="Every number below comes from transactions you actually recorded. Debt payments and savings are tracked separately — never counted as spending."
        action={
          <>
            <button className="btn-primary w-full sm:w-auto" onClick={() => setQuickAdd(true)}><Plus size={16} /> Quick add</button>
            <Link className="btn-secondary w-full sm:w-auto" to="/reports"><Sparkles size={16} /> Monthly report</Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Main balance"
          value={mad(stats.remaining)}
          icon={<Wallet size={20} />}
          tone={stats.remaining >= 0 ? 'positive' : 'negative'}
          hint="Income − expenses − savings − debt payments"
          className="sm:col-span-2 xl:col-span-1"
        />
        <StatCard label="Monthly income" value={mad(stats.income)} icon={<TrendingUp size={20} />} hint={`Base ${num(stats.incomeBase)} + extra ${num(stats.incomeExtra)} MAD`} />
        <StatCard label="Monthly expenses" value={mad(stats.expenses)} icon={<ArrowUpRight size={20} />} tone="negative" hint={`${stats.txCount} transaction${stats.txCount === 1 ? '' : 's'} this month`} />
        <StatCard label="Monthly savings" value={mad(stats.savings)} icon={<PiggyBank size={20} />} tone="positive" hint={`Goal ${mad(stats.savingsGoal)}`} />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total saved (all time)" value={mad(accumulated)} icon={<PiggyBank size={20} />} tone="positive" hint="Never resets each month" />
        <StatCard label="Total debt remaining" value={mad(debtLeft)} icon={<CreditCard size={20} />} tone="warning" hint={`${data.debts.filter((d) => d.status === 'active').length} active debt(s)`} />
        <StatCard label="Debt paid this month" value={mad(stats.debtPayments)} icon={<CreditCard size={20} />} hint="Tracked separately from expenses" />
        <StatCard label="Planned leftover" value={mad(stats.plannedRemaining)} icon={<Sparkles size={20} />} hint="Salary − planned budget − savings target" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Monthly spending & savings"
            subtitle="Last 6 months, from your recorded transactions"
            icon={<TrendingUp size={17} />}
            action={<Link to="/reports" className="text-xs font-semibold text-emerald-400 hover:text-emerald-300">All charts →</Link>}
          />
          <SpendingTrendChart data={trend} />
          <div className="flex flex-wrap gap-4 border-t border-white/[0.06] px-5 py-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-rose-500" /> Expenses</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-500" /> Savings</span>
          </div>
        </Card>

        <Card>
          <CardHeader title="Expenses by category" subtitle={monthLabel(selectedMonth)} icon={<ReceiptText size={17} />} />
          <CategoryPieChart data={stats.categories} />
          {stats.categories.length > 0 && (
            <div className="space-y-2.5 border-t border-white/[0.06] px-5 py-4">
              {stats.categories.slice(0, 5).map((c) => (
                <div key={c.category} className="flex items-center justify-between gap-3 text-xs">
                  <span className="truncate text-slate-300">{c.category}</span>
                  <span className="shrink-0 tabular-nums text-slate-400">{pct(c.percentage)} · {mad(c.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Month vs previous month" subtitle="Based on recorded data only" />
          <div className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
            {[
              { label: 'Expenses', now: comparison.current.expenses, before: comparison.previous.expenses, delta: comparison.expenseDelta, inverse: true, tone: 'text-red-400' },
              { label: 'Savings', now: comparison.current.savings, before: comparison.previous.savings, delta: comparison.savingsDelta, inverse: false, tone: 'text-emerald-400' },
              { label: 'Remaining', now: comparison.current.remaining, before: comparison.previous.remaining, delta: comparison.remainingDelta, inverse: false, tone: 'text-slate-100' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-400">{row.label}</p>
                  <p className={`mt-0.5 break-words text-sm font-semibold tabular-nums ${row.tone}`}>{mad(row.now)}</p>
                  <p className="break-words text-[11px] text-slate-600">was {mad(row.before)}</p>
                </div>
                <div className="shrink-0"><Delta value={row.delta} inverse={row.inverse} /></div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Monthly budget progress" subtitle="Planned values vs actual spending" icon={<TrendingUp size={17} />} />
          <div className="space-y-5 px-4 py-4 sm:px-5 sm:py-5">
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className="break-words text-slate-400">Spending · planned {mad(stats.budgetTotal)}</span>
                <span className="shrink-0 font-semibold text-slate-200">{mad(stats.expenses)}</span>
              </div>
              <ProgressBar value={budgetUsed} tone={budgetUsed > 100 ? 'red' : 'emerald'} />
              <p className="hint">{pct(budgetUsed)} used · {mad(Math.max(0, stats.budgetTotal - stats.expenses))} left</p>
            </div>
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className="break-words text-slate-400">Savings · goal {mad(stats.savingsGoal)}</span>
                <span className="shrink-0 font-semibold text-emerald-400">{mad(stats.savings)}</span>
              </div>
              <ProgressBar value={savingsUsed} tone="emerald" />
              <p className="hint">{pct(savingsUsed)} of this month's goal</p>
            </div>
            <Link to="/budget" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300">
              Edit monthly plan <ArrowRight size={13} />
            </Link>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent transactions"
            subtitle={monthLabel(selectedMonth)}
            action={<Link to="/transactions" className="text-xs font-semibold text-emerald-400 hover:text-emerald-300">View all →</Link>}
          />
          {recent.length ? (
            <TransactionList transactions={recent} />
          ) : (
            <EmptyState
              icon={<ReceiptText size={22} />}
              title="Nothing recorded yet"
              description="Start with one expense, income, saving or debt payment."
              action={<button className="btn-primary" onClick={() => setQuickAdd(true)}><Plus size={15} /> Add transaction</button>}
            />
          )}
        </Card>
      </div>

      <p className="mt-6 text-center text-[11px] text-slate-600">
        Private by design · synced to your secured cloud account · {signed(stats.remaining)} MAD left this month
      </p>

      <TransactionForm open={quickAdd} onClose={() => setQuickAdd(false)} />
    </>
  )
}
