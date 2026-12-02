import type { AppData, BudgetItem, Debt, MonthRecord, SavedReport, SavingsGoal, Settings, Transaction, TxType } from '../types'
import { repairGeminiModel } from './gemini'
import { emptyMonthRecord } from './finance'
import { START_MONTH } from './date'

export type Row = Record<string, unknown>

export type Entity =
  | 'transactions'
  | 'debts'
  | 'goals'
  | 'months'
  | 'reports'
  | 'settings'
  | 'categories'

export interface EntityCounts {
  transactions: number
  debts: number
  goals: number
  months: number
  reports: number
  categories: number
}

export interface CloudSnapshot {
  data: AppData
  counts: EntityCounts
  hasSettings: boolean
}

export interface UpsertRows {
  entity: Entity
  rows: Row[]
}

const num = (v: unknown): number => {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v))
/** Postgres `date` columns reject empty strings, but the app leaves some dates blank. */
const dateOrNull = (v: unknown): string | null => {
  const value = str(v).trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}
const dateOrToday = (v: unknown): string => {
  const value = dateOrNull(v)
  return value ?? new Date().toISOString().slice(0, 10)
}
const iso = (v: unknown, fallback: string): string => {
  const value = str(v)
  if (!value) return fallback
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

export function sourceId(row: Row): string {
  const source = str(row.source_id)
  return source || str(row.id)
}

/**
 * A snapshot is considered to contain real user records when it has at least
 * one financial record. Empty month skeletons and settings alone do not count,
 * so first-time users are never asked to "migrate" an untouched cloud account.
 */
export function hasFinancialRecords(data: AppData): boolean {
  return (
    data.transactions.length > 0 ||
    data.debts.length > 0 ||
    data.goals.length > 0 ||
    Object.keys(data.reports).length > 0
  )
}

/** The first-run demo debt is not something that should be treated as user data. */
export function isSeedOnlyData(data: AppData): boolean {
  return (
    data.transactions.length === 0 &&
    data.goals.length === 0 &&
    Object.keys(data.reports).length === 0 &&
    data.debts.every((debt) => debt.id.startsWith('seed_'))
  )
}

/**
 * Real records created by the user, ignoring the bundled starter debt. Used to
 * decide whether a first sign-in should upload this browser's data or adopt the
 * cloud copy from another device.
 */
export function hasRealUserData(data: AppData): boolean {
  return (
    data.transactions.length > 0 ||
    data.goals.length > 0 ||
    Object.keys(data.reports).length > 0 ||
    data.debts.some((debt) => !debt.id.startsWith('seed_'))
  )
}

export function countRecords(data: AppData): EntityCounts {
  return {
    transactions: data.transactions.length,
    debts: data.debts.length,
    goals: data.goals.length,
    months: data.months.length,
    reports: Object.keys(data.reports).length,
    categories: data.settings.categories.length,
  }
}

// ---------------------------------------------------------------------------
// Rows -> app model
// ---------------------------------------------------------------------------

export function rowToTransaction(row: Row): Transaction {
  return {
    id: sourceId(row),
    type: str(row.type) as TxType,
    title: str(row.title),
    amount: num(row.amount),
    category: str(row.category),
    date: str(row.transaction_date),
    note: str(row.note),
    debtId: row.debt_source_id ? str(row.debt_source_id) : undefined,
    goalId: row.goal_source_id ? str(row.goal_source_id) : undefined,
    createdAt: iso(row.created_at, new Date(0).toISOString()),
  }
}

export function rowToDebt(row: Row): Debt {
  return {
    id: sourceId(row),
    name: str(row.name),
    initialAmount: num(row.initial_amount),
    monthlyPayment: num(row.monthly_payment),
    startDate: str(row.start_date),
    expectedEndDate: str(row.expected_end_date),
    creditor: str(row.creditor),
    notes: str(row.notes),
    status: row.status === 'completed' ? 'completed' : 'active',
    completedAt: str(row.completed_at),
    createdAt: iso(row.created_at, new Date(0).toISOString()),
  }
}

export function rowToGoal(row: Row): SavingsGoal {
  const status = str(row.status)
  return {
    id: sourceId(row),
    name: str(row.name),
    targetAmount: num(row.target_amount),
    creationDate: str(row.creation_date),
    targetDate: str(row.target_date),
    notes: str(row.notes),
    status: status === 'completed' || status === 'paused' ? status : 'active',
    createdAt: iso(row.created_at, new Date(0).toISOString()),
  }
}

export function rowToMonth(row: Row): MonthRecord {
  return {
    key: str(row.month_key),
    income: num(row.income),
    savingsGoal: num(row.savings_goal),
    notes: str(row.notes),
    bestDecisions: str(row.best_decisions),
    mistakes: str(row.mistakes),
    budgetItems: Array.isArray(row.budget_items) ? (row.budget_items as BudgetItem[]) : [],
  }
}

export function rowToReport(row: Row): SavedReport {
  return {
    month: str(row.month_key),
    content: str(row.content),
    model: str(row.model),
    generatedAt: iso(row.generated_at, new Date(0).toISOString()),
  }
}

export function rowToSettings(row: Row, fallback: Settings, categoryNames?: string[]): Settings {
  const categories = categoryNames?.length
    ? categoryNames
    : Array.isArray(row.categories)
      ? (row.categories as string[])
      : fallback.categories
  return {
    monthlySalary: num(row.monthly_salary),
    currency: 'MAD',
    categories,
    defaultBudgetItems: Array.isArray(row.default_budget_items)
      ? (row.default_budget_items as BudgetItem[])
      : fallback.defaultBudgetItems,
    defaultSavingsGoal: num(row.default_savings_goal),
    geminiModel: repairGeminiModel(str(row.gemini_model) || fallback.geminiModel),
    aiKeyStorage: row.ai_key_storage === 'local' ? 'local' : 'session',
    // The Gemini key is deliberately never read from or written to the cloud.
    aiApiKey: '',
  }
}

export interface CloudRows {
  settings: Row | null
  months: Row[]
  transactions: Row[]
  debts: Row[]
  goals: Row[]
  reports: Row[]
  categories: Row[]
}

export function rowsToAppData(rows: CloudRows, fallback: Settings): AppData {
  const categoryNames = [...rows.categories]
    .sort((a, b) => num(a.sort_order) - num(b.sort_order) || str(a.name).localeCompare(str(b.name)))
    .map((r) => str(r.name))
    .filter(Boolean)
  const settings = rowToSettings(rows.settings ?? {}, fallback, categoryNames)
  const reports: Record<string, SavedReport> = {}
  rows.reports.forEach((r) => {
    const report = rowToReport(r)
    if (report.month) reports[report.month] = report
  })
  const months = rows.months.map(rowToMonth).filter((m) => m.key)
  // The app always needs at least its baseline month, even when the account
  // only has a settings row (for example right after signup).
  if (!months.some((m) => m.key === START_MONTH)) months.push(emptyMonthRecord(START_MONTH, { settings }))
  return {
    version: 1,
    settings,
    months,
    transactions: rows.transactions.map(rowToTransaction).filter((t) => t.id),
    debts: rows.debts.map(rowToDebt).filter((d) => d.id),
    goals: rows.goals.map(rowToGoal).filter((g) => g.id),
    reports,
  }
}

// ---------------------------------------------------------------------------
// App model -> rows
// ---------------------------------------------------------------------------

export function transactionToRow(tx: Transaction, userId: string, now = new Date().toISOString()): Row {
  return {
    user_id: userId,
    source_id: tx.id,
    type: tx.type,
    title: tx.title,
    amount: tx.amount,
    category: tx.category,
    note: tx.note,
    transaction_date: dateOrToday(tx.date),
    debt_source_id: tx.debtId ?? null,
    goal_source_id: tx.goalId ?? null,
    created_at: tx.createdAt || now,
  }
}

export function debtToRow(debt: Debt, userId: string, now = new Date().toISOString()): Row {
  return {
    user_id: userId,
    source_id: debt.id,
    name: debt.name,
    initial_amount: debt.initialAmount,
    monthly_payment: debt.monthlyPayment,
    start_date: dateOrNull(debt.startDate),
    expected_end_date: dateOrNull(debt.expectedEndDate),
    creditor: debt.creditor,
    notes: debt.notes,
    status: debt.status,
    completed_at: dateOrNull(debt.completedAt),
    created_at: debt.createdAt || now,
  }
}

export function goalToRow(goal: SavingsGoal, userId: string, now = new Date().toISOString()): Row {
  return {
    user_id: userId,
    source_id: goal.id,
    name: goal.name,
    target_amount: goal.targetAmount,
    creation_date: dateOrNull(goal.creationDate),
    target_date: dateOrNull(goal.targetDate),
    notes: goal.notes,
    status: goal.status,
    created_at: goal.createdAt || now,
  }
}

export function monthToRow(month: MonthRecord, userId: string): Row {
  return {
    user_id: userId,
    month_key: month.key,
    income: month.income,
    savings_goal: month.savingsGoal,
    notes: month.notes,
    best_decisions: month.bestDecisions,
    mistakes: month.mistakes,
    budget_items: month.budgetItems,
  }
}

export function reportToRow(report: SavedReport, userId: string): Row {
  return {
    user_id: userId,
    month_key: report.month,
    content: report.content,
    model: report.model,
    generated_at: report.generatedAt || new Date().toISOString(),
  }
}

export function settingsToRow(settings: Settings, userId: string): Row {
  return {
    user_id: userId,
    monthly_salary: settings.monthlySalary,
    default_savings_goal: settings.defaultSavingsGoal,
    categories: settings.categories,
    default_budget_items: settings.defaultBudgetItems,
    gemini_model: repairGeminiModel(settings.geminiModel),
    ai_key_storage: settings.aiKeyStorage,
  }
}

export function categoryToRow(name: string, index: number, userId: string): Row {
  return {
    user_id: userId,
    source_id: name,
    name,
    sort_order: index,
  }
}

export interface CategoryDiff {
  upserts: string[]
  deletes: string[]
}

export function diffCategories(previous: string[], next: string[]): CategoryDiff {
  const before = new Set(previous)
  const after = new Set(next)
  return {
    upserts: next.filter((name, index) => !before.has(name) || previous.indexOf(name) !== index),
    deletes: previous.filter((name) => !after.has(name)),
  }
}

// ---------------------------------------------------------------------------
// Upsert conflict targets. PostgREST requires these to match unique constraints.
// ---------------------------------------------------------------------------

export const CONFLICT_TARGET: Record<Entity, string> = {
  transactions: 'user_id,source_id',
  debts: 'user_id,source_id',
  goals: 'user_id,source_id',
  months: 'user_id,month_key',
  reports: 'user_id,month_key',
  settings: 'user_id',
  categories: 'user_id,source_id',
}

export const TABLE_NAME: Record<Entity, string> = {
  transactions: 'bf_transactions',
  debts: 'bf_debts',
  goals: 'bf_goals',
  months: 'bf_months',
  reports: 'bf_reports',
  settings: 'bf_settings',
  categories: 'bf_categories',
}

/** Key used by the local outbox and by delete operations. */
export function entityKey(entity: Entity, value: {
  id?: string
  month?: string
  userId?: string
}): string {
  if (entity === 'settings') return 'settings'
  if (entity === 'months' || entity === 'reports') return value.month ?? ''
  return value.id ?? ''
}
