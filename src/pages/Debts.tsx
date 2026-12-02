import { useState } from 'react'
import {
  CalendarClock,
  ChevronDown,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  Trash2,
  TrendingDown,
} from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import type { Debt, DebtStatus } from '../types'
import {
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
import { mad, pct, toNumber } from '../lib/format'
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
  }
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

  const left = totalDebtRemaining(data)
  const paidAll = totalDebtPaid(data)
  const active = data.debts.filter((d) => d.status === 'active').length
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

  return (
    <>
      <PageHeader
        eyebrow="Credits & repayment"
        title="Debts & Credits"
        description="Track every debt with its own balance and payment history. Remaining amounts are always calculated from payments you actually recorded."
        action={<button className="btn-primary" onClick={() => openForm()}><Plus size={16} /> Add debt</button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total debt remaining" value={mad(left)} icon={<CreditCard size={20} />} tone="warning" hint={`${active} active debt${active === 1 ? '' : 's'}`} />
        <StatCard label="Total paid (all time)" value={mad(paidAll)} icon={<TrendingDown size={20} />} tone="positive" hint="From recorded payments" />
        <StatCard label="Paid this month" value={mad(thisMonth)} icon={<Landmark size={20} />} hint="Never counted as expenses" />
        <StatCard label="Tracked debts" value={String(data.debts.length)} icon={<CreditCard size={20} />} hint="Add other debts manually" />
      </div>

      <div className="mt-4 space-y-4">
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
          data.debts.map((debt) => {
            const paid = debtPaid(data, debt)
            const remaining = debtRemaining(data, debt)
            const progress = debtProgress(data, debt)
            const forecast = debtForecast(data, debt, [todayISO(), debt.startDate].sort().at(-1))
            const payments = debtPaymentsFor(data, debt.id)
            const expanded = !!openHistory[debt.id]
            return (
              <Card key={debt.id} className="overflow-hidden">
                <div className="flex flex-col gap-4 border-b border-white/[0.06] p-5 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-100">{debt.name}</h3>
                      <Badge tone={debt.status === 'active' ? 'warning' : 'positive'}>{debt.status === 'active' ? 'Active' : 'Completed'}</Badge>
                    </div>
                    {debt.creditor && <p className="mt-1 text-xs text-slate-500">Creditor: {debt.creditor}</p>}
                    <p className="mt-3 text-[11px] uppercase tracking-wider text-slate-500">Remaining balance</p>
                    <p className="mt-1 text-2xl font-bold text-amber-300">{mad(remaining)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-primary" onClick={() => setPaymentDebt(debt)}><Plus size={15} /> Record payment</button>
                    <button className="btn-secondary" onClick={() => openForm(debt)}><Pencil size={15} /> Edit</button>
                    <button className="btn-danger border border-red-500/20" onClick={() => setDeleting(debt)}><Trash2 size={15} /></button>
                  </div>
                </div>

                <div className="grid gap-5 p-5 lg:grid-cols-2">
                  <div>
                    <div className="mb-2 flex justify-between text-xs">
                      <span className="text-slate-400">Repayment progress</span>
                      <span className="font-semibold text-emerald-400">{pct(progress)}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-700" style={{ width: `${progress}%` }} />
                    </div>
                    <div className="mt-2 flex justify-between text-[11px] text-slate-500">
                      <span>Paid {mad(paid)}</span>
                      <span>Starting {mad(debt.initialAmount)}</span>
                    </div>
                    {debt.notes && <p className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-xs leading-relaxed text-slate-400">{debt.notes}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    {[
                      { label: 'Monthly payment', value: mad(debt.monthlyPayment) },
                      { label: 'Start date', value: formatDate(debt.startDate) },
                      { label: 'Expected end', value: formatDate(debt.expectedEndDate) },
                      { label: 'Remaining months', value: forecast.months === null ? 'Set a payment' : `${forecast.months} month${forecast.months === 1 ? '' : 's'}` },
                      { label: 'Estimated payoff', value: forecast.payoffDate ? formatDate(forecast.payoffDate) : '—' },
                      { label: 'Payments recorded', value: String(payments.length) },
                    ].map((item) => (
                      <div key={item.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500">{item.label}</p>
                        <p className="mt-1.5 font-semibold text-slate-200">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  className="flex w-full items-center justify-between border-t border-white/[0.06] px-5 py-3 text-xs font-medium text-slate-400 transition hover:bg-white/[0.02] hover:text-slate-200"
                  onClick={() => setOpenHistory((s) => ({ ...s, [debt.id]: !expanded }))}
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
                          <div key={p.id} className="flex items-center gap-3 py-3">
                            <CalendarClock size={15} className="text-amber-400" />
                            <div className="flex-1">
                              <p className="text-sm text-slate-200">{p.title}</p>
                              <p className="text-[11px] text-slate-500">{formatDate(p.date)}{p.note ? ` · ${p.note}` : ''}</p>
                            </div>
                            <p className="text-sm font-semibold tabular-nums text-amber-300">{mad(p.amount)}</p>
                            <button className="icon-btn h-8 w-8 hover:bg-red-500/10 hover:text-red-400" onClick={() => setDeletingPayment(p.id)} aria-label="Delete payment"><Trash2 size={14} /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            )
          })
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
          <Field label="Status">
            <select className="input" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as DebtStatus })}>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
            </select>
          </Field>
          <Field label="Notes" className="sm:col-span-2"><textarea className="input min-h-[80px] resize-y" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Plan, conditions, anything important…" /></Field>
        </div>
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
        message="The payment will be removed from your records. The debt balance will increase again and monthly totals will recalculate."
      />
    </>
  )
}
