import type { AppData, BudgetItem, Debt, DebtStatus, MonthRecord, SavingsGoal, Transaction } from '../types'
import { START_MONTH, addMonthsToDate, monthKey, monthsBetween, shiftMonth, todayISO } from './date'
import { clamp } from './format'

export interface CategoryTotal {
  category: string
  amount: number
  percentage: number
}

export interface MonthStats {
  month: string
  incomeBase: number
  incomeExtra: number
  income: number
  expenses: number
  savings: number
  /** Debt payments are their own transaction type — never counted as expenses. */
  debtPayments: number
  remaining: number
  txCount: number
  categories: CategoryTotal[]
  budgetTotal: number
  savingsGoal: number
  /** Planned leftover = base salary − planned expenses − savings target. */
  plannedRemaining: number
}

export interface TrendPoint {
  key: string
  label: string
  expenses: number
  income: number
  savings: number
  debtPayments: number
  remaining: number
}

export interface BudgetActualRow {
  category: string
  planned: number
  actual: number
}

export function emptyMonthRecord(key: string, data: Pick<AppData, 'settings'>): MonthRecord {
  return {
    key,
    income: data.settings.monthlySalary,
    savingsGoal: data.settings.defaultSavingsGoal,
    notes: '',
    bestDecisions: '',
    mistakes: '',
    budgetItems: data.settings.defaultBudgetItems.map((item, i) => ({ ...item, id: `default-${key}-${i}` })),
  }
}

export function getMonthRecord(data: AppData, month: string): MonthRecord {
  return data.months.find((m) => m.key === month) ?? emptyMonthRecord(month, data)
}

export function monthTransactions(data: AppData, month: string): Transaction[] {
  return data.transactions
    .filter((t) => monthKey(t.date) === month)
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))
}

export function sumTransactions(list: Transaction[], type?: Transaction['type']): number {
  return list.reduce((total, t) => (!type || t.type === type ? total + t.amount : total), 0)
}

export function getMonthStats(data: AppData, month: string): MonthStats {
  const record = getMonthRecord(data, month)
  const txs = monthTransactions(data, month)
  const incomeExtra = sumTransactions(txs, 'income')
  const expenses = sumTransactions(txs, 'expense')
  const savings = sumTransactions(txs, 'savings')
  const debtPayments = sumTransactions(txs, 'debt_payment')
  const income = record.income + incomeExtra
  const byCategory = new Map<string, number>()
  txs.forEach((t) => {
    if (t.type === 'expense') byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + t.amount)
  })
  const categories: CategoryTotal[] = [...byCategory.entries()]
    .map(([category, amount]) => ({ category, amount, percentage: expenses > 0 ? (amount / expenses) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount)
  const budgetTotal = record.budgetItems.reduce((sum, item) => sum + item.planned, 0)

  return {
    month,
    incomeBase: record.income,
    incomeExtra,
    income,
    expenses,
    savings,
    debtPayments,
    remaining: income - expenses - savings - debtPayments,
    txCount: txs.length,
    categories,
    budgetTotal,
    savingsGoal: record.savingsGoal,
    plannedRemaining: record.income - budgetTotal - record.savingsGoal,
  }
}

export function totalAccumulatedSavings(data: AppData): number {
  return sumTransactions(data.transactions, 'savings')
}

export function totalDebtPaid(data: AppData): number {
  return sumTransactions(data.transactions, 'debt_payment')
}

export function debtPaymentsFor(data: AppData, debtId: string): Transaction[] {
  return data.transactions
    .filter((t) => t.type === 'debt_payment' && t.debtId === debtId)
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function debtPaid(data: AppData, debt: Debt): number {
  return debtPaymentsFor(data, debt.id).reduce((sum, t) => sum + t.amount, 0)
}

/** Single source of truth: starting balance minus individually recorded payments. */
export function debtRemaining(data: AppData, debt: Debt): number {
  return Math.max(0, debt.initialAmount - debtPaid(data, debt))
}

export function debtProgress(data: AppData, debt: Debt): number {
  if (debt.initialAmount <= 0) return debt.status === 'completed' ? 100 : 0
  return clamp((debtPaid(data, debt) / debt.initialAmount) * 100, 0, 100)
}

export interface DebtCompletion {
  status: DebtStatus
  /** Empty while active; otherwise the date the balance was fully paid. */
  completedAt: string
}

/**
 * Derives completion from the ledger, independently for each debt. Only
 * payments whose debtId matches this debt are counted, so a payment for a
 * different debt can never change this balance. The completion date is the
 * date of the payment that makes confirmed payments reach the original amount
 * (payments are walked in chronological order, so later overpayments do not
 * move the date forward).
 */
export function debtCompletion(data: AppData, debt: Debt): DebtCompletion {
  if (debt.initialAmount <= 0) return { status: 'active', completedAt: '' }
  const payments = debtPaymentsFor(data, debt.id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
  let paid = 0
  for (const payment of payments) {
    paid += payment.amount
    if (paid >= debt.initialAmount) {
      return { status: 'completed', completedAt: payment.date }
    }
  }
  return { status: 'active', completedAt: '' }
}

/**
 * Recalculates every debt from its own payment history. Runs after every
 * mutation and every load, so adding, editing or deleting a payment both
 * completes a fully paid debt and reopens one whose balance became positive.
 */
export function reconcileDebtStatuses(data: AppData): AppData {
  let changed = false
  const debts = data.debts.map((debt) => {
    const completion = debtCompletion(data, debt)
    if (debt.status === completion.status && (debt.completedAt ?? '') === completion.completedAt) {
      return debt
    }
    changed = true
    return { ...debt, status: completion.status, completedAt: completion.completedAt }
  })
  return changed ? { ...data, debts } : data
}

/**
 * A debt is archived exactly when its confirmed payments reached the original
 * amount. The archived state is the persisted `completed` status plus its
 * completion date, so it survives refreshes and syncs with Supabase without a
 * duplicate flag that could disagree with the ledger.
 */
export function isDebtArchived(debt: Debt): boolean {
  return debt.status === 'completed'
}

export function activeDebts(data: AppData): Debt[] {
  return data.debts.filter((debt) => !isDebtArchived(debt))
}

export function completedDebts(data: AppData): Debt[] {
  return data.debts.filter(isDebtArchived)
}

/** Alias used by the Archived / Completed Debts section. */
export function archivedDebts(data: AppData): Debt[] {
  return completedDebts(data)
}

export function totalDebtRemaining(data: AppData): number {
  return activeDebts(data).reduce((sum, debt) => sum + debtRemaining(data, debt), 0)
}

export interface DebtForecast {
  months: number | null
  payoffDate: string | null
}

export function debtForecast(data: AppData, debt: Debt, fromDate = todayISO()): DebtForecast {
  const remaining = debtRemaining(data, debt)
  if (remaining <= 0) return { months: 0, payoffDate: null }
  if (debt.monthlyPayment <= 0) return { months: null, payoffDate: null }
  const months = Math.ceil(remaining / debt.monthlyPayment)
  return { months, payoffDate: addMonthsToDate(fromDate, months) }
}

export function savingsDepositsFor(data: AppData, goalId: string): Transaction[] {
  return data.transactions
    .filter((t) => t.type === 'savings' && t.goalId === goalId)
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function goalSaved(data: AppData, goal: SavingsGoal): number {
  return savingsDepositsFor(data, goal.id).reduce((sum, t) => sum + t.amount, 0)
}

export function goalProgress(data: AppData, goal: SavingsGoal): number {
  if (goal.targetAmount <= 0) return 0
  return clamp((goalSaved(data, goal) / goal.targetAmount) * 100, 0, 100)
}

export function trendData(data: AppData, endMonth: string, count = 6): TrendPoint[] {
  const first = shiftMonth(endMonth, -(count - 1))
  const start = first < START_MONTH ? START_MONTH : first
  return monthsBetween(start, endMonth).map((key) => {
    const stats = getMonthStats(data, key)
    return {
      key,
      label: key.slice(5),
      expenses: stats.expenses,
      income: stats.income,
      savings: stats.savings,
      debtPayments: stats.debtPayments,
      remaining: stats.remaining,
    }
  })
}

export function savingsGrowthData(data: AppData, endMonth: string, count = 6): TrendPoint[] {
  const first = shiftMonth(endMonth, -(count - 1))
  const start = first < START_MONTH ? START_MONTH : first
  let running = data.transactions
    .filter((t) => t.type === 'savings' && monthKey(t.date) < start)
    .reduce((sum, t) => sum + t.amount, 0)
  return monthsBetween(start, endMonth).map((key) => {
    running += getMonthStats(data, key).savings
    return {
      key,
      label: key.slice(5),
      expenses: 0,
      income: 0,
      savings: running,
      debtPayments: 0,
      remaining: 0,
    }
  })
}

export function debtReductionData(data: AppData, endMonth: string, count = 6): TrendPoint[] {
  const first = shiftMonth(endMonth, -(count - 1))
  const start = first < START_MONTH ? START_MONTH : first
  return monthsBetween(start, endMonth).map((key) => {
    const paidBefore = data.transactions
      .filter((t) => t.type === 'debt_payment' && monthKey(t.date) <= key)
      .reduce((sum, t) => sum + t.amount, 0)
    const startingTotal = data.debts.reduce((sum, d) => sum + d.initialAmount, 0)
    return {
      key,
      label: key.slice(5),
      expenses: 0,
      income: 0,
      savings: 0,
      debtPayments: Math.max(0, startingTotal - paidBefore),
      remaining: 0,
    }
  })
}

export function budgetVsActual(data: AppData, month: string): BudgetActualRow[] {
  const record = getMonthRecord(data, month)
  const txs = monthTransactions(data, month)
  const map = new Map<string, { planned: number; actual: number }>()
  const ensure = (category: string) => {
    if (!map.has(category)) map.set(category, { planned: 0, actual: 0 })
    return map.get(category)!
  }
  record.budgetItems.forEach((item) => {
    ensure(item.category || 'Other').planned += item.planned
  })
  txs.forEach((t) => {
    if (t.type === 'expense') ensure(t.category || 'Other').actual += t.amount
  })
  return [...map.entries()]
    .filter(([, v]) => v.planned > 0 || v.actual > 0)
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.actual + b.planned - (a.actual + a.planned))
}

export function categoryTotalsForRange(data: AppData, months: string[]): CategoryTotal[] {
  const set = new Set(months)
  const byCategory = new Map<string, number>()
  data.transactions.forEach((t) => {
    if (t.type === 'expense' && set.has(monthKey(t.date))) {
      byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + t.amount)
    }
  })
  const total = [...byCategory.values()].reduce((a, b) => a + b, 0)
  return [...byCategory.entries()]
    .map(([category, amount]) => ({ category, amount, percentage: total > 0 ? (amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount)
}

export function monthComparison(data: AppData, month: string) {
  const current = getMonthStats(data, month)
  const previous = getMonthStats(data, shiftMonth(month, -1))
  const delta = (now: number, before: number) => (before === 0 ? (now === 0 ? 0 : null) : ((now - before) / before) * 100)
  return {
    current,
    previous,
    expenseDelta: delta(current.expenses, previous.expenses),
    savingsDelta: delta(current.savings, previous.savings),
    remainingDelta: delta(current.remaining, previous.remaining),
  }
}

export function allMonths(data: AppData, upTo: string): string[] {
  const months = new Set<string>([START_MONTH, upTo, ...data.months.map((m) => m.key), ...data.transactions.map((t) => monthKey(t.date))])
  const earliest = [...months].sort()[0] ?? START_MONTH
  const latest = [...months].sort().at(-1) ?? upTo
  const latestEnough = latest > upTo ? latest : upTo
  return monthsBetween(earliest < START_MONTH ? START_MONTH : earliest, latestEnough)
}

export function defaultBudgetItems(): BudgetItem[] {
  return [
    { id: 'seed_chatgpt', name: 'ChatGPT', planned: 70, category: 'Subscriptions' },
    { id: 'seed_abolmo', name: 'Abolmo', planned: 50, category: 'Subscriptions' },
    { id: 'seed_spotify', name: 'Spotify', planned: 23, category: 'Subscriptions' },
    { id: 'seed_mimi', name: 'Mimi', planned: 150, category: 'Mimi / Cat' },
    { id: 'seed_club', name: 'Club / Gym', planned: 150, category: 'Sport / Gym' },
    { id: 'seed_bus', name: 'Bus', planned: 75, category: 'Transport' },
    { id: 'seed_kaffe', name: 'Kaffe', planned: 150, category: 'Food / Coffee' },
    { id: 'seed_capsole', name: 'Capsole', planned: 100, category: 'Personal' },
  ]
}

export function seedData(): AppData {
  const settings: AppData['settings'] = {
    monthlySalary: 2200,
    currency: 'MAD',
    categories: [
      'Subscriptions',
      'Transport',
      'Food / Coffee',
      'Personal',
      'Mimi / Cat',
      'Sport / Gym',
      'Shopping',
      'Education',
      'Family',
      'Other',
    ],
    defaultBudgetItems: defaultBudgetItems(),
    defaultSavingsGoal: 1000,
  }
  return {
    version: 1,
    settings,
    months: [emptyMonthRecord(START_MONTH, { settings })],
    transactions: [],
    debts: [
      {
        id: 'seed_pc_credit',
        name: 'PC Credit',
        initialAmount: 6300,
        monthlyPayment: 1600,
        startDate: '2027-01-01',
        expectedEndDate: '2027-05-01',
        creditor: 'PC credit',
        notes:
          'Starting balance 6,300 MAD at the beginning of the January 2027 repayment plan. Target ~1,600 MAD/month and finish as soon as possible while keeping a small reserve. Values are editable.',
        status: 'active',
        createdAt: new Date().toISOString(),
      },
    ],
    goals: [],
    reports: {},
  }
}

export function isValidBackup(value: unknown): value is AppData {
  if (!value || typeof value !== 'object') return false
  const d = value as Partial<AppData>
  return (
    d.version === 1 &&
    !!d.settings &&
    Array.isArray(d.months) &&
    Array.isArray(d.transactions) &&
    Array.isArray(d.debts) &&
    Array.isArray(d.goals) &&
    !!d.reports &&
    typeof d.reports === 'object'
  )
}
