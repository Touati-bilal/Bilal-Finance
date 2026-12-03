import { useState } from 'react'
import { Copy, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import type { BudgetItem } from '../types'
import { getMonthRecord, getMonthStats, budgetVsActual } from '../lib/finance'
import { num, toNumber, uid, mad, pct } from '../lib/format'
import { monthLabel } from '../lib/date'
import { BudgetVsActualChart } from '../components/Charts'
import { Card, CardHeader, ConfirmDialog, Field, Modal, PageHeader, StatCard, ProgressBar } from '../components/Primitives'

export function Budget() {
  const { data, selectedMonth, updateMonth, updateSettings, notify } = useFinance()
  const record = getMonthRecord(data, selectedMonth)
  const stats = getMonthStats(data, selectedMonth)
  const rows = budgetVsActual(data, selectedMonth)
  const [editing, setEditing] = useState<BudgetItem | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [planned, setPlanned] = useState('')
  const [category, setCategory] = useState(data.settings.categories[0] ?? 'Other')
  const [deleting, setDeleting] = useState<BudgetItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [copying, setCopying] = useState(false)

  function openForm(item?: BudgetItem) {
    setEditing(item ?? null)
    setName(item?.name ?? '')
    setPlanned(item ? String(item.planned) : '')
    setCategory(item?.category ?? data.settings.categories[0] ?? 'Other')
    setFormOpen(true)
  }

  async function saveItem() {
    if (saving) return
    const value = toNumber(planned)
    if (!name.trim() || value < 0) return notify('Give the item a name and a valid amount', 'error')
    const items = editing
      ? record.budgetItems.map((i) => (i.id === editing.id ? { ...i, name: name.trim(), planned: value, category } : i))
      : [...record.budgetItems, { id: uid('budget'), name: name.trim(), planned: value, category }]
    setSaving(true)
    try {
      const ok = await updateMonth(selectedMonth, { budgetItems: items })
      if (!ok) return
      notify(editing ? 'Budget item updated' : 'Budget item added')
      setFormOpen(false)
    } finally {
      setSaving(false)
    }
  }

  async function copyPlan() {
    if (copying) return
    setCopying(true)
    try {
      const results = await Promise.all([
        ...data.months.map((m) =>
          m.key === selectedMonth
            ? Promise.resolve(true)
            : updateMonth(m.key, { budgetItems: record.budgetItems.map((i) => ({ ...i, id: uid('budget') })) }),
        ),
        updateSettings({ defaultBudgetItems: record.budgetItems.map((i) => ({ ...i, id: uid('budget') })), defaultSavingsGoal: record.savingsGoal, monthlySalary: record.income }),
      ])
      if (results.every(Boolean)) notify('Plan copied to every month and set as default')
    } finally {
      setCopying(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={`${monthLabel(selectedMonth)} plan`}
        title="Monthly Budget"
        description="Your planned amounts — clearly separated from what actually happened. Change the plan any time without touching recorded transactions."
        action={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button className="btn-secondary flex-1 sm:flex-none" onClick={copyPlan} disabled={copying}><Copy size={15} /> {copying ? 'Copying…' : 'Copy to all months'}</button>
            <button className="btn-primary flex-1 sm:flex-none" onClick={() => openForm()}><Plus size={16} /> Add item</button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Monthly salary" value={mad(stats.incomeBase)} icon={<Sparkles size={19} />} hint="Editable for this month" />
        <StatCard label="Planned expenses" value={mad(stats.budgetTotal)} icon={<Sparkles size={19} />} hint="Excludes savings" />
        <StatCard label="Savings target" value={mad(stats.savingsGoal)} icon={<Sparkles size={19} />} tone="positive" hint="Planned, not yet saved" />
        <StatCard label="Expected personal money" value={mad(stats.plannedRemaining)} icon={<Sparkles size={19} />} tone={stats.plannedRemaining >= 0 ? 'positive' : 'negative'} hint="Salary − plan − savings target" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader
            title="Planned monthly expenses"
            subtitle={`Editable plan for ${monthLabel(selectedMonth)} — these are not actual transactions`}
            icon={<Sparkles size={16} />}
          />
          <div className="table-wrap mx-4 mt-4 min-w-0 max-w-full">
            <table className="table">
              <thead><tr><th className="th">Item</th><th className="th">Category</th><th className="th text-right">Planned</th><th className="th text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-white/[0.05]">
                {record.budgetItems.map((item) => (
                  <tr key={item.id} className="hover:bg-white/[0.02]">
                    <td className="td font-medium text-slate-200">{item.name}</td>
                    <td className="td text-slate-400">{item.category}</td>
                    <td className="td text-right font-semibold tabular-nums text-sky-300">{num(item.planned)} MAD</td>
                    <td className="td text-right">
                      <button className="icon-btn h-8 w-8" onClick={() => openForm(item)} aria-label={`Edit ${item.name}`}><Pencil size={14} /></button>
                      <button className="icon-btn h-8 w-8 hover:bg-red-500/10 hover:text-red-400" onClick={() => setDeleting(item)} aria-label={`Delete ${item.name}`}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
                <tr className="bg-white/[0.02] font-semibold">
                  <td className="td text-slate-200" colSpan={2}>Total planned expenses</td>
                  <td className="td text-right text-sky-300">{mad(stats.budgetTotal)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="hint px-5 pb-5">Savings ({mad(stats.savingsGoal)}) is a separate target and is not included in planned expenses.</p>
        </Card>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="This month's settings" subtitle="Values used in all calculations" />
            <div className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
              <Field label="Starting income / salary (MAD)" hint="Extra income transactions are added on top.">
                <input className="input" type="number" min="0" step="1" value={record.income} onChange={(e) => updateMonth(selectedMonth, { income: toNumber(e.target.value) })} />
              </Field>
              <Field label="Monthly savings goal (MAD)">
                <input className="input" type="number" min="0" step="1" value={record.savingsGoal} onChange={(e) => updateMonth(selectedMonth, { savingsGoal: toNumber(e.target.value) })} />
              </Field>
              <div className="break-words rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-xs leading-relaxed text-slate-400">
                Planned formula: <span className="text-slate-200">{num(record.income)} − {num(stats.budgetTotal)} − {num(record.savingsGoal)} = <strong className="text-emerald-400">{num(stats.plannedRemaining)} MAD</strong></span>
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Actual vs planned" subtitle={`${mad(stats.expenses)} spent this month`} />
            <div className="space-y-3 px-4 py-4 sm:px-5 sm:py-5">
              <div>
                <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs"><span className="text-slate-400">Spending used</span><span className="shrink-0 font-semibold text-slate-200">{pct(stats.budgetTotal > 0 ? (stats.expenses / stats.budgetTotal) * 100 : 0)}</span></div>
                <ProgressBar value={stats.budgetTotal > 0 ? (stats.expenses / stats.budgetTotal) * 100 : 0} tone={stats.expenses > stats.budgetTotal ? 'red' : 'emerald'} />
              </div>
              <div>
                <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs"><span className="text-slate-400">Savings goal reached</span><span className="shrink-0 font-semibold text-emerald-400">{pct(stats.savingsGoal > 0 ? (stats.savings / stats.savingsGoal) * 100 : 0)}</span></div>
                <ProgressBar value={stats.savingsGoal > 0 ? (stats.savings / stats.savingsGoal) * 100 : 0} />
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader title="Budget vs actual by category" subtitle="Blue = planned · Red = actual spending from transactions" />
        <BudgetVsActualChart data={rows} />
      </Card>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit budget item' : 'New budget item'}>
        <div className="min-w-0 space-y-4">
          <Field label="Item name"><input className="input" placeholder="e.g. Spotify" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Planned amount (MAD)"><input className="input" type="number" min="0" step="1" value={planned} onChange={(e) => setPlanned(e.target.value)} /></Field>
          <Field label="Maps to expense category" hint="Actual spending in this category is compared with the planned amount.">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {data.settings.categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
          <button className="btn-primary" onClick={saveItem} disabled={saving}>{saving ? 'Saving…' : 'Save item'}</button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return false
          const ok = await updateMonth(selectedMonth, { budgetItems: record.budgetItems.filter((i) => i.id !== deleting.id) })
          if (ok) notify('Budget item removed', 'info')
          return ok
        }}
        title="Remove budget item?"
        message={`“${deleting?.name ?? ''}” will be removed from this month's plan. Recorded transactions are not affected.`}
      />
    </>
  )
}
