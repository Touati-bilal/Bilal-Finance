import { useState } from 'react'
import { CalendarDays, Flag, Pencil, PiggyBank, Plus, Target, Trash2 } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import type { GoalStatus, SavingsGoal, Transaction } from '../types'
import { getMonthStats, goalProgress, goalSaved, savingsGrowthData, savingsDepositsFor, totalAccumulatedSavings } from '../lib/finance'
import { formatDate, todayISO } from '../lib/date'
import { mad, num, pct, toNumber } from '../lib/format'
import { SavingsGrowthChart } from '../components/Charts'
import { Badge, Card, CardHeader, ConfirmDialog, EmptyState, Field, Modal, PageHeader, ProgressBar, StatCard } from '../components/Primitives'
import { TransactionForm } from '../components/TransactionForm'
import { TransactionList } from '../components/TransactionList'

function emptyGoal(): Omit<SavingsGoal, 'id' | 'createdAt'> {
  return { name: '', targetAmount: 0, creationDate: todayISO(), targetDate: '', notes: '', status: 'active' }
}

export function Savings() {
  const { data, selectedMonth, addGoal, updateGoal, deleteGoal, deleteTransaction, notify } = useFinance()
  const stats = getMonthStats(data, selectedMonth)
  const accumulated = totalAccumulatedSavings(data)
  const [goalForm, setGoalForm] = useState(false)
  const [editing, setEditing] = useState<SavingsGoal | null>(null)
  const [draft, setDraft] = useState<Omit<SavingsGoal, 'id' | 'createdAt'>>(emptyGoal())
  const [deletingGoal, setDeletingGoal] = useState<SavingsGoal | null>(null)
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null)
  const [depositGoal, setDepositGoal] = useState<SavingsGoal | null>(null)
  const [depositOpen, setDepositOpen] = useState(false)
  const [editTx, setEditTx] = useState<Transaction | null>(null)
  const [goalSaving, setGoalSaving] = useState(false)

  const history = data.transactions
    .filter((t) => t.type === 'savings')
    .sort((a, b) => b.date.localeCompare(a.date))
  const targetProgress = stats.savingsGoal > 0 ? (stats.savings / stats.savingsGoal) * 100 : 0

  function openForm(goal?: SavingsGoal) {
    setEditing(goal ?? null)
    setDraft(goal ? { ...goal } : emptyGoal())
    setGoalForm(true)
  }

  async function saveGoal() {
    if (goalSaving) return
    if (!draft.name.trim() || draft.targetAmount <= 0) return notify('Enter a goal name and target above 0', 'error')
    setGoalSaving(true)
    try {
      const payload = { ...draft, name: draft.name.trim() }
      const ok = editing ? await updateGoal(editing.id, payload) : await addGoal(payload)
      if (!ok) return
      notify(editing ? 'Savings goal updated' : 'Savings goal created')
      setGoalForm(false)
    } finally {
      setGoalSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Build your reserve"
        title="Savings"
        description={`Monthly target ${mad(stats.savingsGoal)} after the PC credit phase. Deposits are recorded separately and accumulated savings never reset.`}
        action={<button className="btn-primary w-full sm:w-auto" onClick={() => { setEditTx(null); setDepositGoal(null); setDepositOpen(true) }}><Plus size={16} /> Add deposit</button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Saved this month" value={mad(stats.savings)} icon={<PiggyBank size={20} />} tone="positive" hint={`Target ${mad(stats.savingsGoal)}`} />
        <StatCard label="Total accumulated" value={mad(accumulated)} icon={<Target size={20} />} tone="positive" hint="All-time deposits" />
        <StatCard label="This month's progress" value={pct(targetProgress)} icon={<Flag size={20} />} hint={`${mad(Math.max(0, stats.savingsGoal - stats.savings))} to go`} />
        <StatCard label="Deposits recorded" value={String(history.length)} icon={<PiggyBank size={20} />} hint="Individual savings records" />
      </div>

      <Card className="mt-4">
        <CardHeader title="Savings growth" subtitle="Cumulative deposits, month by month" icon={<Target size={16} />} />
        <SavingsGrowthChart data={savingsGrowthData(data, selectedMonth, 6)} />
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader
              title="Financial goals"
              subtitle="Money assigned to something specific"
              icon={<Flag size={16} />}
              action={<button className="btn-secondary" onClick={() => openForm()}><Plus size={15} /> New goal</button>}
            />
            {data.goals.length === 0 ? (
              <EmptyState
                icon={<Flag size={23} />}
                title="No savings goals yet"
                description="Create a goal with a target amount and date, then link deposits to it as you save."
                action={<button className="btn-primary" onClick={() => openForm()}><Plus size={15} /> Create goal</button>}
              />
            ) : (
              <div className="space-y-4 p-4 sm:p-5">
                {data.goals.map((goal) => {
                  const saved = goalSaved(data, goal)
                  const progress = goalProgress(data, goal)
                  const deposits = savingsDepositsFor(data, goal.id)
                  return (
                    <div key={goal.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 sm:p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="break-words font-semibold text-slate-100">{goal.name}</h4>
                            <Badge tone={goal.status === 'completed' ? 'positive' : goal.status === 'paused' ? 'warning' : 'info'}>{goal.status}</Badge>
                          </div>
                          <p className="mt-1 break-words text-xs text-slate-500">
                            Created {formatDate(goal.creationDate)}{goal.targetDate ? ` · Target ${formatDate(goal.targetDate)}` : ''}
                          </p>
                        </div>
                        <div className="flex max-w-full flex-wrap items-center justify-end gap-1">
                          <button className="btn-primary" onClick={() => { setEditTx(null); setDepositGoal(goal); setDepositOpen(true) }}><Plus size={14} /> Deposit</button>
                          <button className="icon-btn" onClick={() => openForm(goal)} aria-label={`Edit ${goal.name}`}><Pencil size={15} /></button>
                          <button className="icon-btn hover:bg-red-500/10 hover:text-red-400" onClick={() => setDeletingGoal(goal)} aria-label={`Delete ${goal.name}`}><Trash2 size={15} /></button>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                        <span className="min-w-0 break-words text-slate-400">{mad(saved)} saved of {num(goal.targetAmount)} MAD</span>
                        <span className="shrink-0 font-semibold text-emerald-400">{pct(progress)}</span>
                      </div>
                      <ProgressBar value={progress} className="mt-2" />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        <span>{deposits.length} deposit{deposits.length === 1 ? '' : 's'}</span>
                        <span className="break-words text-right">{mad(Math.max(0, goal.targetAmount - saved))} remaining</span>
                      </div>
                      {goal.notes && <p className="mt-3 break-words text-xs text-slate-500">{goal.notes}</p>}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>

        <Card>
          <CardHeader title="Savings history" subtitle="Every deposit, all months" icon={<CalendarDays size={16} />} />
          <TransactionList
            transactions={history.slice(0, 8)}
            onEdit={(tx) => setEditTx(tx)}
            onDelete={(tx) => setDeletingTx(tx)}
            emptyTitle="No deposits recorded"
            emptyDescription="Use “Add deposit” to record money moved into savings."
          />
          {history.length > 8 && <p className="border-t border-white/[0.06] px-5 py-3 text-center text-xs text-slate-500">Showing 8 most recent of {history.length}</p>}
        </Card>
      </div>

      <Modal open={goalForm} onClose={() => setGoalForm(false)} title={editing ? 'Edit savings goal' : 'New savings goal'}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Goal name" className="sm:col-span-2"><input className="input" placeholder="e.g. Emergency fund" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Target amount (MAD)"><input className="input" type="number" min="0" step="0.01" value={draft.targetAmount} onChange={(e) => setDraft({ ...draft, targetAmount: toNumber(e.target.value) })} /></Field>
          <Field label="Status">
            <select className="input" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as GoalStatus })}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
          </Field>
          <Field label="Creation date"><input className="input" type="date" value={draft.creationDate} onChange={(e) => setDraft({ ...draft, creationDate: e.target.value })} /></Field>
          <Field label="Target date"><input className="input" type="date" value={draft.targetDate} onChange={(e) => setDraft({ ...draft, targetDate: e.target.value })} /></Field>
          <Field label="Notes" className="sm:col-span-2"><textarea className="input min-h-[72px] resize-y" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></Field>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setGoalForm(false)} disabled={goalSaving}>Cancel</button>
          <button className="btn-primary" onClick={saveGoal} disabled={goalSaving}>{goalSaving ? 'Saving…' : 'Save goal'}</button>
        </div>
      </Modal>

      <TransactionForm
        open={depositOpen}
        onClose={() => { setDepositOpen(false); setDepositGoal(null) }}
        edit={editTx ?? null}
        defaultType="savings"
        defaultGoalId={depositGoal?.id}
      />
      <ConfirmDialog
        open={!!deletingGoal}
        onClose={() => setDeletingGoal(null)}
        onConfirm={async () => {
          if (!deletingGoal) return false
          const ok = await deleteGoal(deletingGoal.id)
          if (ok) notify('Goal removed; deposits still count toward total savings', 'info')
          return ok
        }}
        title="Delete this goal?"
        message={`“${deletingGoal?.name ?? ''}” will be removed. Deposits already recorded remain in your savings history and total.`}
      />
      <ConfirmDialog
        open={!!deletingTx}
        onClose={() => setDeletingTx(null)}
        onConfirm={async () => {
          if (!deletingTx) return false
          const ok = await deleteTransaction(deletingTx.id)
          if (ok) notify('Deposit deleted', 'info')
          return ok
        }}
        title="Delete this deposit?"
        message="The deposit will be removed from savings history and your accumulated total will recalculate."
      />
    </>
  )
}
