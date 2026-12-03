import { Link } from 'react-router-dom'
import { Bot, ClipboardList, Download, Sparkles, TrendingUp } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import {
  budgetVsActual,
  getMonthRecord,
  getMonthStats,
  monthTransactions,
  savingsGrowthData,
  trendData,
} from '../lib/finance'
import { monthLabel } from '../lib/date'
import { mad, num } from '../lib/format'
import {
  BudgetVsActualChart,
  CategoryPieChart,
  IncomeVsExpensesChart,
  SavingsGrowthChart,
  SpendingTrendChart,
} from '../components/Charts'
import { Card, CardHeader, EmptyState, Field, PageHeader } from '../components/Primitives'
import { TransactionList } from '../components/TransactionList'

export function Reports() {
  const { data, selectedMonth, updateMonth, notify } = useFinance()
  const stats = getMonthStats(data, selectedMonth)
  const record = getMonthRecord(data, selectedMonth)
  const txs = monthTransactions(data, selectedMonth)
  const report = data.reports[selectedMonth]
  const trend = trendData(data, selectedMonth, 6)

  function exportMonth() {
    const payload = {
      month: selectedMonth,
      summary: stats,
      notes: { notes: record.notes, bestDecisions: record.bestDecisions, mistakes: record.mistakes },
      transactions: txs,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bilal-finance-${selectedMonth}.json`
    a.click()
    URL.revokeObjectURL(url)
    notify('Month archive exported')
  }

  return (
    <>
      <PageHeader
        eyebrow="Monthly archive"
        title="Monthly Reports"
        description={`A permanent record of ${monthLabel(selectedMonth)}. Switch months above — nothing is overwritten or deleted.`}
        action={<button className="btn-secondary w-full sm:w-auto" onClick={exportMonth}><Download size={15} /> Export month</button>}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: 'Income', value: mad(stats.income), tone: 'text-emerald-400' },
          { label: 'Expenses', value: mad(stats.expenses), tone: 'text-red-400' },
          { label: 'Savings', value: mad(stats.savings), tone: 'text-emerald-400' },
          { label: 'Debt payments', value: mad(stats.debtPayments), tone: 'text-amber-300' },
          { label: 'Remaining', value: mad(stats.remaining), tone: stats.remaining >= 0 ? 'text-slate-100' : 'text-red-400' },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <p className="break-words text-[11px] uppercase tracking-wider text-slate-500">{s.label}</p>
            <p className={`mt-2 break-words text-base font-bold tabular-nums sm:text-lg ${s.tone}`}>{s.value}</p>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Notes & reflection" subtitle="Saved with this month forever" icon={<ClipboardList size={16} />} />
          <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
            <Field label="Monthly notes" className="sm:col-span-2">
              <textarea className="input min-h-[80px] resize-y" placeholder="What happened this month?" value={record.notes} onChange={(e) => updateMonth(selectedMonth, { notes: e.target.value })} />
            </Field>
            <Field label="Best financial decisions">
              <textarea className="input min-h-[90px] resize-y" placeholder="What went well?" value={record.bestDecisions} onChange={(e) => updateMonth(selectedMonth, { bestDecisions: e.target.value })} />
            </Field>
            <Field label="Mistakes to avoid next month">
              <textarea className="input min-h-[90px] resize-y" placeholder="What would you change?" value={record.mistakes} onChange={(e) => updateMonth(selectedMonth, { mistakes: e.target.value })} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="AI analysis" subtitle="Generated on demand from your records" icon={<Bot size={16} />} />
          <div className="flex h-full flex-col items-start justify-center gap-4 px-4 py-5 sm:px-5 sm:py-6">
            {report ? (
              <>
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4 text-sm text-emerald-200">
                  <p className="font-semibold">Report ready</p>
                  <p className="mt-1 text-xs text-emerald-300/70">Generated {new Date(report.generatedAt).toLocaleString()} · {report.model}</p>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">Open the analyst page to read the full report or generate a fresh one.</p>
              </>
            ) : (
              <EmptyState
                icon={<Sparkles size={22} />}
                title="No report yet"
                description="Configure your Groq key in Settings, then analyze this month on demand from the analyst page."
              />
            )}
            <Link to="/analyst" className="btn-primary"><Sparkles size={15} /> Open AI analyst</Link>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Spending trend" subtitle="Last 6 months" icon={<TrendingUp size={16} />} />
          <SpendingTrendChart data={trend} />
        </Card>
        <Card>
          <CardHeader title="Income vs expenses" subtitle="Last 6 months" />
          <IncomeVsExpensesChart data={trend} />
        </Card>
        <Card>
          <CardHeader title="Expenses by category" subtitle={monthLabel(selectedMonth)} />
          <CategoryPieChart data={stats.categories} />
        </Card>
        <Card>
          <CardHeader title="Savings growth" subtitle="Cumulative deposits" />
          <SavingsGrowthChart data={savingsGrowthData(data, selectedMonth, 6)} />
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Budget vs actual" subtitle="Planned categories against real spending" />
          <BudgetVsActualChart data={budgetVsActual(data, selectedMonth)} />
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Transaction log" subtitle={`${num(txs.length)} records in ${monthLabel(selectedMonth)}`} />
        <TransactionList transactions={txs} emptyTitle="No transactions this month" emptyDescription="Switch month above or add a transaction from the dashboard." />
      </Card>
    </>
  )
}
