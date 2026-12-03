import type { ReactNode } from 'react'
import { ArrowDownLeft, ArrowUpRight, Landmark, Pencil, PiggyBank, Trash2 } from 'lucide-react'
import type { Transaction, TxType } from '../types'
import { TX_TYPE_LABELS } from '../types'
import { formatShortDate } from '../lib/date'
import { mad } from '../lib/format'
import { EmptyState } from './Primitives'

const style: Record<TxType, { icon: typeof ArrowUpRight; box: string; amount: string; sign: string }> = {
  expense: { icon: ArrowUpRight, box: 'bg-red-500/10 text-red-400', amount: 'text-red-400', sign: '−' },
  income: { icon: ArrowDownLeft, box: 'bg-emerald-500/10 text-emerald-400', amount: 'text-emerald-400', sign: '+' },
  savings: { icon: PiggyBank, box: 'bg-sky-500/10 text-sky-400', amount: 'text-sky-300', sign: '+' },
  debt_payment: { icon: Landmark, box: 'bg-amber-500/10 text-amber-400', amount: 'text-amber-300', sign: '−' },
}

export function TransactionRow({
  tx,
  onEdit,
  onDelete,
}: {
  tx: Transaction
  onEdit?: (tx: Transaction) => void
  onDelete?: (tx: Transaction) => void
}) {
  const s = style[tx.type]
  const Icon = s.icon
  return (
    <div className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.02]">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${s.box}`}>
        <Icon size={17} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-200">{tx.title}</p>
        <p className="mt-0.5 truncate text-[11px] text-slate-500">
          {TX_TYPE_LABELS[tx.type]} · {tx.category} · {formatShortDate(tx.date)}
          {tx.note ? ` · ${tx.note}` : ''}
        </p>
      </div>
      <p className={`shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums sm:text-sm ${s.amount}`}>
        {s.sign}{mad(tx.amount)}
      </p>
      {(onEdit || onDelete) && (
        <div className="ml-1 flex shrink-0 items-center gap-0.5">
          {onEdit && (
            <button className="icon-btn h-8 w-8" onClick={() => onEdit(tx)} aria-label={`Edit ${tx.title}`}>
              <Pencil size={14} />
            </button>
          )}
          {onDelete && (
            <button className="icon-btn h-8 w-8 hover:bg-red-500/10 hover:text-red-400" onClick={() => onDelete(tx)} aria-label={`Delete ${tx.title}`}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function TransactionList({
  transactions,
  onEdit,
  onDelete,
  emptyTitle = 'No transactions yet',
  emptyDescription = 'Add your first transaction to start seeing real numbers everywhere in the app.',
  emptyAction,
}: {
  transactions: Transaction[]
  onEdit?: (tx: Transaction) => void
  onDelete?: (tx: Transaction) => void
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
}) {
  if (transactions.length === 0) {
    return <EmptyState icon={<ArrowUpRight size={24} />} title={emptyTitle} description={emptyDescription} action={emptyAction} />
  }
  return (
    <div className="divide-y divide-white/[0.05]">
      {transactions.map((tx) => (
        <TransactionRow key={tx.id} tx={tx} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </div>
  )
}
