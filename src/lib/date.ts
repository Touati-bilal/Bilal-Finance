export const START_MONTH = '2026-12'

export function monthKey(dateISO: string): string {
  return dateISO.slice(0, 7)
}

export function todayISO(): string {
  const d = new Date()
  const m = `${d.getMonth() + 1}`.padStart(2, '0')
  const day = `${d.getDate()}`.padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function currentMonthKey(): string {
  return todayISO().slice(0, 7)
}

/** The app's history starts in December 2026. Never default to an earlier period. */
export function defaultMonthKey(): string {
  const now = currentMonthKey()
  return now >= START_MONTH ? now : START_MONTH
}

export function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split('-').map(Number)
  const d = new Date(year, month - 1 + delta, 1)
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}`
}

export function monthLabel(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key || '—'
  const [year, month] = key.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 1),
  )
}

export function shortMonthLabel(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key || '—'
  const [year, month] = key.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(year, month - 1, 1)) +
    ` '${`${year}`.slice(-2)}`
}

export function monthsBetween(from: string, to: string): string[] {
  const result: string[] = []
  let cursor = from
  let guard = 0
  while (cursor <= to && guard < 600) {
    result.push(cursor)
    cursor = shiftMonth(cursor, 1)
    guard += 1
  }
  return result
}

export function daysInMonth(key: string): number {
  const [year, month] = key.split('-').map(Number)
  return new Date(year, month, 0).getDate()
}

/** A sensible date inside `key`: today's day when possible, otherwise the last day. */
export function dateInMonth(key: string): string {
  const now = todayISO()
  if (now.slice(0, 7) === key) return now
  return `${key}-${`${Math.min(Number(now.slice(8, 10)), daysInMonth(key))}`.padStart(2, '0')}`
}

export function formatDate(iso: string): string {
  if (!iso) return '—'
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(year, month - 1, day),
  )
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—'
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(
    new Date(year, month - 1, day),
  )
}

export function addMonthsToDate(iso: string, count: number): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  const d = new Date(year, month - 1 + count, 1)
  const max = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, max))
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`
}

export function monthDiff(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm)
}
