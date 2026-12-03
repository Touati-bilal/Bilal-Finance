import { useState } from 'react'
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  Trash2,
  TrendingDown,
} from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import type { AppData, Debt } from '../types'
import {
  activeDebts,
  archivedDebts,
  debtCompletion,
  debtForecast,
  debtPaid,
  debtPaymentsFor,
  debtProgress,
  debtReductionData,
  debtRemaining,
  getMonthStats,
  totalDebtPaid,
  totalDebtRemaining,
} from '../lib/finance'
import { formatDate, todayISO } from '../lib/date'
import { clamp, mad, pct, toNumber } from '../lib/format'
import { DebtReductionChart } from '../components/Charts'
import { Badge, Card, CardHeader, ConfirmDialog, EmptyState, Field, Modal, PageHeader, StatCard } from '../components/Primitives'
import { TransactionForm } from '../components/TransactionForm'

function emptyDebt(): Omit<Debt, 'id' | 'createdAt'> {
  return {
    name: '',
    initialAmount: 0,
    monthlyPayment: 0,
    startDate: todayISO(),
    expectedEndDate: '',
    creditor: '',
    notes: '',
    status: 'active',
    completedAt: '',
  }
}

function DebtCard({
  data,
  debt,
  expanded,
  onToggleHistory,
  onRecordPayment,
  onEdit,
  onDelete,
  onDeletePayment,
}: {
  data: AppData
  debt: Debt
  expanded: boolean
  onToggleHistory: () => void
  onRecordPayment?: () => void
  onEdit: () => void
  onDelete: () => void
  onDeletePayment: (paymentId: string) => void
}) {
  const paid = debtPaid(data, debt)
  const remaining = debtRemaining(data, debt)
  const progress = debtProgress(data, debt)
  const forecast = debtForecast(data, debt, [todayISO(), debt.startDate].sort().at(-1))
  const payments = debtPaymentsFor(data, debt.id)
  const completed = debt.status === 'completed'
  const completedOn = debt.completedAt || debtCompletion(data, debt).completedAt

  const facts = completed
    ? [
        { label: 'Original amount', value: mad(debt.initialAmount) },
        { label: 'Total paid', value: mad(paid) },
        { label: 'Remaining balance', value: mad(remaining) },
        { label: 'Completion date', value: formatDate(completedOn) },
        { label: 'Creditor', value: debt.creditor || '—' },
        { label: 'Start date', value: formatDate(debt.startDate) },
        { label: 'Payments recorded', value: String(payments.length) },
        { label: 'Status', value: 'Completed' },
      ]
    : [
        { label: 'Monthly payment', value: mad(debt.monthlyPayment) },
        { label: 'Start date', value: formatDate(debt.startDate) },
        { label: 'Expected end', value: formatDate(debt.expectedEndDate) },
        { label: 'Remaining months', value: forecast.months === null ? 'Set a payment' : `${forecast.months} month${forecast.months === 1 ? '' : 's'}` },
        { label: 'Estimated payoff', value: forecast.payoffDate ? formatDate(forecast.payoffDate) : '—' },
        { label: 'Payments recorded', value: String(payments.length) },
      ]

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-4 border-b border-white/[0.06] p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words text-base font-semibold text-slate-100">{debt.name}</h3>
            <Badge tone={completed ? 'positive' : 'warning'}>{completed ? 'Completed' : 'Active'}</Badge>
            {completed && <span className="chip border-emerald-500/25 bg-emerald-500/10 !text-[10px] text-emerald-300">Archived</span>}
          </div>
          {debt.creditor && <p className="mt-1 text-xs text-slate-500">Creditor: {debt.creditor}</p>}
          {completed && (
            <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
              <CheckCircle2 size={13} /> Completed on {formatDate(completedOn)}
            </p>
          )}
          <p className="mt-3 text-[11px] uppercase tracking-wider text-slate-500">Remaining balance</p>
          <p className={`mt-1 break-words text-xl font-bold sm:text-2xl ${completed ? 'text-emerald-300' : 'text-amber-300'}`}>{mad(remaining)}</p>
        </div>
        <div className="flex max-w-full flex-wrap gap-2 sm:justify-end">
          {!completed && onRecordPayment && (
            <button className="btn-primary" onClick={onRecordPayment}><Plus size={15} /> Record payment</button>
          )}
          <button className="btn-secondary" onClick={onEdit}><Pencil size={15} /> Edit</button>
          {!completed && <button className="btn-danger border border-red-500/20" onClick={onDelete} aria-label={`Delete ${debt.name}`}><Trash2 size={15} /></button>}
        </div>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-2">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs">
            <span className="text-slate-400">Repayment progress</span>
            <span className="shrink-0 font-semibold text-emerald-400">{pct(progress)}</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-700" style={{ width: `${clamp(progress, 0, 100)}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span className="break-words">Paid {mad(paid)}</span>
            <span className="break-words text-right">Starting {mad(debt.initialAmount)}</span>
          </div>
          {debt.notes && <p className="mt-4 break-words rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-xs leading-relaxed text-slate-400">{debt.notes}</p>}
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-3 text-xs">
          {facts.map((item) => (
            <div key={item.label} className="min-w-0 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="break-words text-[10px] uppercase tracking-wider text-slate-500">{item.label}</p>
              <p className="mt-1.5 break-words font-semibold text-slate-200">{item.value}</p>
            </div>
          ))}
        </div>
      </div>

      <button
        className="flex w-full items-center justify-between border-t border-white/[0.06] px-5 py-3 text-xs font-medium text-slate-400 transition hover:bg-white/[0.02] hover:text-slate-200"
        onClick={onToggleHistory}
      >
        <span>Payment history ({payments.length})</span>
        <ChevronDown size={15} className={`transition ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && (
        <div className="border-t border-white/[0.06] px-5 py-3">
          {payments.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">No payments recorded for this debt yet.</p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {payments.map((p) => (
                <div key={p.id} className="flex items-center gap-2.5 py-3 sm:gap-3">
                  <CalendarClock size={15} className="shrink-0 text-amber-400" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm text-slate-200">{p.title}</p>
                    <p className="break-words text-[11px] text-slate-500">{formatDate(p.date)}{p.note ? ` · ${p.note}` : ''}</p>
                  </div>
                  <p className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-amber-300 sm:text-sm">{mad(p.amount)}</p>
                  <button className="icon-btn h-8 w-8 hover:bg-red-500/10 hover:text-red-400" onClick={() => onDeletePayment(p.id)} aria-label="Delete payment"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

export function Debts() {
  const { data, selectedMonth, addDebt, updateDebt, deleteDebt, deleteTransaction, notify } = useFinance()
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<Debt | null>(null)
  const [draft, setDraft] = useState<Omit<Debt, 'id' | 'createdAt'>>(emptyDebt())
  const [deleting, setDeleting] = useState<Debt | null>(null)
  const [deletingPayment, setDeletingPayment] = useState<string | null>(null)
  const [paymentDebt, setPaymentDebt] = useState<Debt | null>(null)
  const [openHistory, setOpenHistory] = useState<Record<string, boolean>>({})

  const active = activeDebts(data)
  const completed = archivedDebts(data)
  const left = totalDebtRemaining(data)
  const paidAll = totalDebtPaid(data)
  const thisMonth = getMonthStats(data, selectedMonth).debtPayments

  function openForm(debt?: Debt) {
    setEditing(debt ?? null)
    setDraft(debt ? { ...debt } : emptyDebt())
    setFormOpen(true)
  }

  async function saveDebt() {
    if (saving) return
    if (!draft.name.trim() || draft.initialAmount <= 0) return notify('Enter a name and a starting balance above 0', 'error')
    setSaving(true)
    try {
      const payload = { ...draft, name: draft.name.trim() }
      // Nothing is shown as "added" until Supabase confirms the write. On
      // failure the form stays open with every value intact.
      const ok = editing ? await updateDebt(editing.id, payload) : await addDebt(payload)
      if (!ok) {
        notify(editing ? 'Debt changes were not saved. Your edits are still here.' : 'Debt was not saved. Your entries are still here.', 'error')
        return
      }
      notify(editing ? 'Debt updated successfully' : 'Debt added successfully')
      setFormOpen(false)
    } finally {
      setSaving(false)
    }
  }

  function toggleHistory(id: string) {
    setOpenHistory((state) => ({ ...state, [id]: !state[id] }))
  }

  return (
    <>
      <PageHeader
        eyebrow="Credits & repayment"
        title="Debts & Credits"
        description="Track every debt with its own balance and payment history. A fully paid debt is completed and archived automatically, leaving the Active list."
        action={<button className="btn-primary w-full sm:w-auto" onClick={() => openForm()}><Plus size={16} /> Add debt</button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total debt remaining" value={mad(left)} icon={<CreditCard size={20} />} tone="warning" hint={`${active.length} active debt${active.length === 1 ? '' : 's'}`} />
        <StatCard label="Total paid (all time)" value={mad(paidAll)} icon={<TrendingDown size={20} />} tone="positive" hint="From recorded payments" />
        <StatCard label="Paid this month" value={mad(thisMonth)} icon={<Landmark size={20} />} hint="Never counted as expenses" />
        <StatCard label="Tracked debts" value={String(data.debts.length)} icon={<CreditCard size={20} />} hint={`${completed.length} archived / completed`} />
      </div>

      <div className="mt-6 space-y-6">
        {data.debts.length === 0 ? (
          <Card>
            <EmptyState
              icon={<CreditCard size={24} />}
              title="No debts tracked"
              description="Add your PC credit or any other debt to see balances, progress and payoff estimates."
              action={<button className="btn-primary" onClick={() => openForm()}><Plus size={15} /> Add debt</button>}
            />
          </Card>
        ) : (
          <>
            <section aria-labelledby="active-debts-heading">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 id="active-debts-heading" className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                  Active debts <span className="ml-1 text-slate-600">{active.length}</span>
                </h2>
              </div>
              {active.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<CheckCircle2 size={24} />}
                    title="No active debts"
                    description="Every tracked debt has been fully paid. Archived / completed debts and their payment history are kept below."
                    action={<button className="btn-primary" onClick={() => openForm()}><Plus size={15} /> Add debt</button>}
                  />
                </Card>
              ) : (
                <div className="space-y-4">
                  {active.map((debt) => (
                    <DebtCard
                      key={debt.id}
                      data={data}
                      debt={debt}
                      expanded={!!openHistory[debt.id]}
                      onToggleHistory={() => toggleHistory(debt.id)}
                      onRecordPayment={() => setPaymentDebt(debt)}
                      onEdit={() => openForm(debt)}
                      onDelete={() => setDeleting(debt)}
                      onDeletePayment={setDeletingPayment}
                    />
                  ))}
                </div>
              )}
            </section>

            <section aria-labelledby="completed-debts-heading">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 id="completed-debts-heading" className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
                  <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
                  <span className="min-w-0 break-words">Archived / Completed Debts</span>
                  <span className="text-slate-600">{completed.length}</span>
                </h2>
              </div>
              {completed.length === 0 ? (
                <Card>
                  <p className="px-5 py-6 text-center text-xs text-slate-500">
                    No archived debts yet. When confirmed payments reach a debt’s original amount, it is completed, archived and moved here automatically.
                  </p>
                </Card>
              ) : (
                <div className="space-y-4">
                  {completed.map((debt) => (
                    <DebtCard
                      key={debt.id}
                      data={data}
                      debt={debt}
                      expanded={!!openHistory[debt.id]}
                      onToggleHistory={() => toggleHistory(debt.id)}
                      onEdit={() => openForm(debt)}
                      onDelete={() => setDeleting(debt)}
                      onDeletePayment={setDeletingPayment}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {data.debts.length > 0 && (
        <Card className="mt-4">
          <CardHeader title="Debt reduction" subtitle="Remaining balance across all tracked debts over time" icon={<TrendingDown size={16} />} />
          <DebtReductionChart data={debtReductionData(data, selectedMonth, 6)} />
        </Card>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit debt' : 'Add a debt'} width="max-w-2xl">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Debt name"><input className="input" placeholder="e.g. PC Credit" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Creditor / person"><input className="input" placeholder="e.g. Store, bank, friend" value={draft.creditor} onChange={(e) => setDraft({ ...draft, creditor: e.target.value })} /></Field>
          <Field label="Starting balance (MAD)" hint="Known outstanding amount when tracking began.">
            <input className="input" type="number" min="0" step="0.01" value={draft.initialAmount} onChange={(e) => setDraft({ ...draft, initialAmount: toNumber(e.target.value) })} />
          </Field>
          <Field label="Planned monthly payment (MAD)"><input className="input" type="number" min="0" step="0.01" value={draft.monthlyPayment} onChange={(e) => setDraft({ ...draft, monthlyPayment: toNumber(e.target.value) })} /></Field>
          <Field label="Start date"><input className="input" type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></Field>
          <Field label="Expected end date"><input className="input" type="date" value={draft.expectedEndDate} onChange={(e) => setDraft({ ...draft, expectedEndDate: e.target.value })} /></Field>
          <Field label="Notes" className="sm:col-span-2"><textarea className="input min-h-[80px] resize-y" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Plan, conditions, anything important…" /></Field>
        </div>
        <p className="hint">Status is automatic: total confirmed payments ≥ starting balance marks the debt Completed and archives it. Deleting a payment or raising the balance restores it to Active.</p>
        <p className="hint">Remaining balance = starting balance − recorded payments. Edit the starting balance to recalibrate after an off-app adjustment.</p>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setFormOpen(false)}>Cancel</button>
          <button className="btn-primary" onClick={saveDebt} disabled={saving}>{saving ? 'Saving…' : 'Save debt'}</button>
        </div>
      </Modal>

      <TransactionForm
        open={!!paymentDebt}
        onClose={() => setPaymentDebt(null)}
        edit={null}
        defaultType="debt_payment"
        defaultDebtId={paymentDebt?.id}
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return false
          const ok = await deleteDebt(deleting.id)
          if (ok) notify('Debt removed; its payment records remain as generic debt payments', 'info')
          return ok
        }}
        title="Delete this debt?"
        message={`“${deleting?.name ?? ''}” will be removed. Individual payment transactions are kept but will no longer be linked to this debt. Consider editing instead if you only need to change the balance.`}
        confirmLabel="Delete debt"
      />
      <ConfirmDialog
        open={!!deletingPayment}
        onClose={() => setDeletingPayment(null)}
        onConfirm={async () => {
          if (!deletingPayment) return false
          const ok = await deleteTransaction(deletingPayment)
          if (ok) notify('Payment record deleted', 'info')
          return ok
        }}
        title="Delete this payment?"
        message="The payment will be removed from your records. The debt balance will increase again and its status will be recalculated automatically."
      />
    </>
  )
}
