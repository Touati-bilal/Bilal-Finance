import { useMemo, useState } from 'react'
import { Plus, Search, SlidersHorizontal } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import type { Transaction, TxType } from '../types'
import { TX_TYPES, TX_TYPE_LABELS } from '../types'
import { monthLabel } from '../lib/date'
import { mad } from '../lib/format'
import { Card, CardHeader, ConfirmDialog, PageHeader } from '../components/Primitives'
import { TransactionForm } from '../components/TransactionForm'
import { TransactionList } from '../components/TransactionList'

export function Transactions() {
  const { data, selectedMonth, deleteTransaction, notify } = useFinance()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const [type, setType] = useState<TxType | 'all'>('all')
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')

  const monthTxs = useMemo(
    () =>
      data.transactions
        .filter((t) => t.date.startsWith(selectedMonth))
        .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date))),
    [data.transactions, selectedMonth],
  )

  const filtered = monthTxs.filter((t) => {
    if (type !== 'all' && t.type !== type) return false
    if (category !== 'all' && t.category !== category) return false
    const q = search.trim().toLowerCase()
    return !q || `${t.title} ${t.note} ${t.category}`.toLowerCase().includes(q)
  })

  const totals = {
    expenses: filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
    savings: filtered.filter((t) => t.type === 'savings').reduce((s, t) => s + t.amount, 0),
    debt: filtered.filter((t) => t.type === 'debt_payment').reduce((s, t) => s + t.amount, 0),
  }

  const categories = [...new Set(monthTxs.map((t) => t.category))].sort()

  function openNew() {
    setEditing(null)
    setFormOpen(true)
  }

  return (
    <>
      <PageHeader
        eyebrow={`${monthLabel(selectedMonth)} ledger`}
        title="Transactions"
        description="Record every dirham in seconds. Each transaction is stored locally and feeds every calculation in the app."
        action={<button className="btn-primary w-full sm:w-auto" onClick={openNew}><Plus size={16} /> Add transaction</button>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="break-words text-[11px] uppercase tracking-wider text-slate-500">Expenses shown</p>
          <p className="mt-1.5 break-words text-lg font-bold text-red-400 sm:text-xl">{mad(totals.expenses)}</p>
        </Card>
        <Card className="p-4">
          <p className="break-words text-[11px] uppercase tracking-wider text-slate-500">Savings shown</p>
          <p className="mt-1.5 break-words text-lg font-bold text-emerald-400 sm:text-xl">{mad(totals.savings)}</p>
        </Card>
        <Card className="p-4">
          <p className="break-words text-[11px] uppercase tracking-wider text-slate-500">Debt payments shown</p>
          <p className="mt-1.5 break-words text-lg font-bold text-amber-300 sm:text-xl">{mad(totals.debt)}</p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={`${filtered.length} transaction${filtered.length === 1 ? '' : 's'}`}
          subtitle={`All records for ${monthLabel(selectedMonth)}`}
          icon={<SlidersHorizontal size={16} />}
        />
        <div className="flex flex-col gap-3 border-b border-white/[0.06] px-4 py-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              className="input pl-9"
              placeholder="Search title, note or category…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className={`chip transition ${type === 'all' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'hover:border-white/25'}`}
              onClick={() => setType('all')}
            >
              All types
            </button>
            {TX_TYPES.map((t) => (
              <button
                key={t}
                className={`chip transition ${type === t ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'hover:border-white/25'}`}
                onClick={() => setType(t)}
              >
                {TX_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
          <select className="input sm:w-44" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <TransactionList
          transactions={filtered}
          onEdit={(tx) => { setEditing(tx); setFormOpen(true) }}
          onDelete={setDeleting}
          emptyTitle={monthTxs.length === 0 ? `No transactions in ${monthLabel(selectedMonth)}` : 'No matches'}
          emptyDescription={monthTxs.length === 0 ? 'Add your first record for this month using the button above.' : 'Try a different search, type or category.'}
          emptyAction={monthTxs.length === 0 ? <button className="btn-primary" onClick={openNew}><Plus size={15} /> Add transaction</button> : undefined}
        />
      </Card>

      <TransactionForm open={formOpen} onClose={() => setFormOpen(false)} edit={editing} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return false
          const ok = await deleteTransaction(deleting.id)
          if (ok) notify('Transaction deleted', 'info')
          return ok
        }}
        title="Delete this transaction?"
        message={`“${deleting?.title ?? ''}” (${mad(deleting?.amount ?? 0)}) will be permanently removed. Your dashboard and monthly totals will recalculate immediately.`}
      />
    </>
  )
}
