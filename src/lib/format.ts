const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

export function num(value: number): string {
  return nf.format(Number.isFinite(value) ? value : 0)
}

export function mad(value: number): string {
  return `${num(value)} MAD`
}

export function signed(value: number): string {
  const prefix = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${prefix}${num(Math.abs(value))}`
}

export function pct(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '0%'
  return `${value.toFixed(digits)}%`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function toNumber(value: string | number | undefined | null): number {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID()}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`
}
