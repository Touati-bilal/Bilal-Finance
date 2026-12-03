import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { clamp } from '../lib/format'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>
}

export function CardHeader({
  title,
  subtitle,
  action,
  icon,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5 sm:py-4">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {icon && <div className="mt-0.5 shrink-0 text-emerald-400">{icon}</div>}
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold text-slate-100">{title}</h3>
          {subtitle && <p className="mt-0.5 break-words text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="max-w-full shrink-0">{action}</div>}
    </div>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400">{eyebrow}</p>}
        <h1 className="break-words text-[22px] font-bold tracking-tight text-slate-50 sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">{description}</p>}
      </div>
      {action && <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto [&>*]:max-w-full">{action}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  icon,
  tone = 'default',
  hint,
  className = '',
}: {
  label: string
  value: string
  icon: ReactNode
  tone?: 'default' | 'positive' | 'negative' | 'warning'
  hint?: ReactNode
  className?: string
}) {
  const tones = {
    default: 'text-slate-50',
    positive: 'text-emerald-400',
    negative: 'text-red-400',
    warning: 'text-amber-400',
  }
  const iconTones = {
    default: 'bg-white/[0.05] text-slate-300',
    positive: 'bg-emerald-500/10 text-emerald-400',
    negative: 'bg-red-500/10 text-red-400',
    warning: 'bg-amber-500/10 text-amber-400',
  }
  return (
    <Card className={`card-hover p-4 sm:p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-xs font-medium uppercase tracking-wider text-slate-400">{label}</p>
          <p className={`mt-2.5 truncate text-[22px] font-bold leading-none tracking-tight sm:text-[26px] ${tones[tone]}`} title={value}>
            {value}
          </p>
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${iconTones[tone]}`}>{icon}</div>
      </div>
      {hint && <div className="mt-3 break-words text-xs text-slate-500">{hint}</div>}
    </Card>
  )
}

export function ProgressBar({ value, tone = 'emerald', className = '' }: { value: number; tone?: 'emerald' | 'red' | 'amber' | 'blue'; className?: string }) {
  const colors = {
    emerald: 'bg-emerald-500',
    red: 'bg-red-500',
    amber: 'bg-amber-500',
    blue: 'bg-sky-500',
  }
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full bg-white/[0.07] ${className}`}>
      <div
        className={`h-full rounded-full transition-[width] duration-700 ease-out ${colors[tone]}`}
        style={{ width: `${clamp(value, 0, 100)}%` }}
        role="progressbar"
        aria-valuenow={Math.round(clamp(value, 0, 100))}
        aria-valuemin={0}
        aria-valuemax={100}
      />
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center sm:px-6 sm:py-14">
      <div className="mb-4 flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-500">
        {icon}
      </div>
      <h3 className="break-words text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
      {action && <div className="mt-5 max-w-full">{action}</div>}
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  width = 'max-w-lg',
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  width?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        className={`animate-scaleIn max-h-[92vh] w-full ${width} overflow-y-auto rounded-t-2xl border border-white/10 bg-ink-850 shadow-2xl sm:rounded-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/[0.07] bg-ink-850/95 px-5 py-4 backdrop-blur">
          <div>
            <h2 className="text-base font-semibold text-slate-100">{title}</h2>
            {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Delete',
  requireText,
}: {
  open: boolean
  onClose: () => void
  /** Return false to keep the dialog open after a failed database write. */
  onConfirm: () => void | boolean | Promise<boolean | void>
  title: string
  message: string
  confirmLabel?: string
  requireText?: string
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => setValue(''), [open])
  const ready = !requireText || value.trim() === requireText
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="rounded-xl border border-red-500/20 bg-red-500/[0.06] p-4 text-sm leading-relaxed text-red-200/90">
        {message}
      </div>
      {requireText && (
        <div className="mt-5">
          <label className="label">Type “{requireText}” to confirm</label>
          <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder={requireText} />
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-danger border border-red-500/30" disabled={!ready || busy} onClick={async () => {
          setBusy(true)
          try {
            const ok = await onConfirm()
            if (ok !== false) onClose()
          } finally {
            setBusy(false)
          }
        }}>
          {busy ? 'Saving…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint block">{hint}</span>}
    </label>
  )
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'positive' | 'negative' | 'warning' | 'info' }) {
  const tones = {
    neutral: 'border-white/10 bg-white/[0.04] text-slate-300',
    positive: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
    negative: 'border-red-500/25 bg-red-500/10 text-red-300',
    warning: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
    info: 'border-sky-500/25 bg-sky-500/10 text-sky-300',
  }
  return <span className={`chip ${tones[tone]}`}>{children}</span>
}
