import { useEffect, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Landmark, PiggyBank, Receipt } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import type { Transaction, TxType } from '../types'
import { TX_TYPES, TX_TYPE_LABELS } from '../types'
import { dateInMonth } from '../lib/date'
import { toNumber } from '../lib/format'
import { Field, Modal } from './Primitives'

const typeIcons: Record<TxType, typeof Receipt> = {
  expense: ArrowUpRight,
  income: ArrowDownLeft,
  savings: PiggyBank,
  debt_payment: Landmark,
}

interface Props {
  open: boolean
  onClose: () => void
  edit?: Transaction | null
  defaultType?: TxType
  defaultDate?: string
  defaultDebtId?: string
  defaultGoalId?: string
}

export function TransactionForm({ open, onClose, edit, defaultType = 'expense', defaultDate, defaultDebtId, defaultGoalId }: Props) {
  const { data, selectedMonth, addTransaction, updateTransaction, notify } = useFinance()
  const [type, setType] = useState<TxType>(defaultType)
  const [amount, setAmount] = useState('')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('Food / Coffee')
  const [date, setDate] = useState('')
  const [note, setNote] = useState('')
  const [debtId, setDebtId] = useState('')
  const [goalId, setGoalId] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // A ref guards against a second click arriving before the disabled state is
  // painted. Without it a fast double tap could record a repayment twice.
  const submittingRef = useRef(false)

  useEffect(() => {
    if (!open) return
    setType(edit?.type ?? defaultType)
    setAmount(edit ? String(edit.amount) : '')
    setTitle(edit?.title ?? '')
    setCategory(edit?.category ?? (defaultType === 'expense' ? 'Food / Coffee' : 'Other'))
    setDate(edit?.date ?? defaultDate ?? dateInMonth(selectedMonth))
    setNote(edit?.note ?? '')
    setDebtId(edit?.debtId ?? defaultDebtId ?? data.debts.find((d) => d.status === 'active')?.id ?? '')
    setGoalId(edit?.goalId ?? defaultGoalId ?? '')
    setError('')
    setSaving(false)
    submittingRef.current = false
  }, [open, edit, defaultType, defaultDate, defaultDebtId, defaultGoalId, selectedMonth, data.debts])

  const categories = type === 'expense' ? data.settings.categories : type === 'income' ? ['Income'] : type === 'savings' ? ['Savings'] : ['Debt payment']
  // Only active debts are offered, plus the debt this payment is already linked
  // to when correcting an older payment on a completed debt.
  const selectableDebts = data.debts.filter((d) => d.status === 'active' || d.id === debtId)

  async function submit() {
    if (saving || submittingRef.current) return
    const value = toNumber(amount)
    if (value <= 0) return setError('Enter an amount greater than 0.')
    if (!title.trim()) return setError('Add a short title.')
    if (!date) return setError('Choose a date.')
    if (type === 'debt_payment' && !debtId) return setError('Select which debt this payment belongs to.')
    const payload = {
      type,
      amount: value,
      title: title.trim(),
      category: type === 'expense' ? category : TX_TYPE_LABELS[type],
      date,
      note: note.trim(),
      debtId: type === 'debt_payment' ? debtId : undefined,
      goalId: type === 'savings' ? goalId || undefined : undefined,
    }
    submittingRef.current = true
    setSaving(true)
    setError('')
    try {
      // Success is only announced after Supabase confirms the write. On a
      // failure the form stays open with every value still filled in.
      const ok = edit ? await updateTransaction(edit.id, payload) : await addTransaction(payload)
      if (!ok) {
        setError('Not saved. Your entries are still here — check the error and retry.')
        return
      }
      notify(edit ? 'Transaction updated' : 'Transaction saved — dashboard updated')
      onClose()
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={edit ? 'Edit transaction' : 'New transaction'}
      description="Every dirham recorded here updates your dashboard instantly."
      width="max-w-xl"
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TX_TYPES.map((t) => {
          const Icon = typeIcons[t]
          const active = type === t
          return (
            <button
              key={t}
              onClick={() => {
                setType(t)
                setCategory(t === 'expense' ? 'Food / Coffee' : TX_TYPE_LABELS[t])
              }}
              className={`flex flex-col items-center gap-2 rounded-xl border px-2 py-3 text-[11px] font-semibold transition sm:text-xs ${
                active
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/[0.08] bg-ink-900/60 text-slate-400 hover:border-white/20'
              }`}
            >
              <Icon size={18} />
              {TX_TYPE_LABELS[t]}
            </button>
          )
        })}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="Amount (MAD)">
          <input className="input text-lg font-semibold" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <Field label="Title / description">
          <input className="input" placeholder={type === 'expense' ? 'e.g. Kaffe' : 'e.g. Monthly salary'} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Date">
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={type === 'expense' ? 'Category' : type === 'debt_payment' ? 'Debt' : 'Savings goal (optional)'}>
          {type === 'debt_payment' ? (
            <select className="input" value={debtId} onChange={(e) => setDebtId(e.target.value)}>
              <option value="">Select debt…</option>
              {selectableDebts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          ) : type === 'savings' ? (
            <select className="input" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">No specific goal</option>
              {data.goals.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          ) : (
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Note (optional)" className="sm:col-span-2">
          <textarea className="input min-h-[76px] resize-y" placeholder="Anything worth remembering…" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      {type === 'debt_payment' && (
        <p className="hint">Payments reduce the selected debt automatically and are never counted as expenses. When confirmed payments reach the starting balance, the debt is marked Completed.</p>
      )}
      {type === 'savings' && (
        <p className="hint">Savings are tracked separately and never reset when a new month starts.</p>
      )}
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

      <div className="mt-6 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn-primary" onClick={submit} disabled={saving}>{saving ? 'Saving…' : edit ? 'Save changes' : 'Add transaction'}</button>
      </div>
    </Modal>
  )
}
