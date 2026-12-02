import { supabase } from './supabase'
import type { AppData, Settings } from '../types'
import {
  CONFLICT_TARGET,
  TABLE_NAME,
  categoryToRow,
  debtToRow,
  goalToRow,
  hasFinancialRecords,
  monthToRow,
  reportToRow,
  rowsToAppData,
  settingsToRow,
  transactionToRow,
  type CloudRows,
  type Entity,
  type Row,
} from './cloudSchema'

export interface CloudSnapshot {
  data: AppData
  hasSettings: boolean
  hasFinancialRecords: boolean
}

export interface SyncResult {
  upserted: number
  deleted: number
}

const CHUNK_SIZE = 400

const ENTITY_LABEL: Record<Entity, string> = {
  transactions: 'transactions',
  debts: 'debts',
  goals: 'savings goals',
  months: 'monthly budgets',
  reports: 'monthly reports',
  settings: 'settings',
  categories: 'categories',
}

function describeDatabaseError(error: unknown): string {
  if (!error) return 'Unknown database error.'
  if (typeof error === 'string') return error
  const e = error as { message?: string; details?: string; hint?: string; code?: string }
  const parts = [e.message, e.details, e.hint].filter(Boolean)
  const text = parts.join(' — ') || 'Unknown database error.'
  return e.code ? `${text} [${e.code}]` : text
}

/** Keep the full PostgREST error fields visible while developing. */
function logDatabaseError(operation: string, error: unknown) {
  if (!import.meta.env.DEV || !error || typeof error === 'string') return
  const e = error as { message?: string; code?: string; details?: string; hint?: string }
  console.error(`[Supabase] ${operation} failed`, {
    message: e.message,
    code: e.code,
    details: e.details,
    hint: e.hint,
  })
}

async function requireUserId(): Promise<string> {
  // Use the cached session rather than a network round-trip to /auth/v1/user.
  // Every query is still owner-scoped by RLS, and this keeps saves working on
  // slow or flaky connections.
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error(`Could not verify your session: ${error.message}. Please sign in again.`)
  const userId = data.session?.user.id
  if (!userId) throw new Error('Your session has expired. Please sign in again.')
  return userId
}

function chunks<T>(items: T[], size = CHUNK_SIZE): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

function rowEqual(a: Row, b: Row): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Stable, order-independent representation of user data. The local Gemini key
 * is intentionally excluded: it is never part of cloud state.
 */
export function canonicalData(data: AppData): string {
  const bySource = (a: Row, b: Row) => String(a.source_id).localeCompare(String(b.source_id))
  const byMonth = (a: Row, b: Row) => String(a.month_key).localeCompare(String(b.month_key))
  return JSON.stringify({
    settings: settingsToRow(data.settings, 'user'),
    categories: data.settings.categories.map((name, index) => categoryToRow(name, index, 'user')),
    transactions: data.transactions.map((tx) => transactionToRow(tx, 'user')).sort(bySource),
    debts: data.debts.map((debt) => debtToRow(debt, 'user')).sort(bySource),
    goals: data.goals.map((goal) => goalToRow(goal, 'user')).sort(bySource),
    months: data.months.map((month) => monthToRow(month, 'user')).sort(byMonth),
    reports: Object.values(data.reports).map((report) => reportToRow(report, 'user')).sort(byMonth),
  })
}

export function cloudDataEqual(a: AppData, b: AppData): boolean {
  return canonicalData(a) === canonicalData(b)
}

async function upsertRows(entity: Entity, rows: Row[], userId: string): Promise<number> {
  if (rows.length === 0) return 0
  let count = 0
  for (const batch of chunks(rows)) {
    const { error } = await supabase
      .from(TABLE_NAME[entity])
      .upsert(batch, { onConflict: CONFLICT_TARGET[entity] })
    if (error) {
      logDatabaseError(`upsert ${TABLE_NAME[entity]}`, error)
      throw new Error(`Could not save ${ENTITY_LABEL[entity]} (user ${userId.slice(0, 8)}…): ${describeDatabaseError(error)}`)
    }
    count += batch.length
  }
  return count
}

async function deleteByColumn(entity: Entity, column: string, values: string[]): Promise<number> {
  if (values.length === 0) return 0
  let count = 0
  for (const batch of chunks(values)) {
    const { error } = await supabase.from(TABLE_NAME[entity]).delete().in(column, batch)
    if (error) {
      logDatabaseError(`delete ${TABLE_NAME[entity]}`, error)
      throw new Error(`Could not delete ${ENTITY_LABEL[entity]}: ${describeDatabaseError(error)}`)
    }
    count += batch.length
  }
  return count
}

/**
 * Uploads every local record with idempotent upserts. Safe to call repeatedly:
 * (user_id, source_id) and (user_id, month_key) uniqueness guarantee that the
 * same record is never inserted twice. Never deletes cloud records.
 */
async function pushAll(data: AppData): Promise<SyncResult> {
  return saveChanges(null, data)
}

/**
 * Diffs the last known cloud state against the new local state and performs
 * only the required INSERT/UPDATE/DELETE operations. This is the function the
 * app runs after every change, so it is the single source of truth for sync.
 */
async function saveChanges(previous: AppData | null, next: AppData): Promise<SyncResult> {
  const userId = await requireUserId()
  let upserted = 0
  let deleted = 0

  // Categories first: they are referenced (by name) by budgets and transactions.
  const prevCategories = previous?.settings.categories ?? []
  if (!previous || JSON.stringify(prevCategories) !== JSON.stringify(next.settings.categories)) {
    upserted += await upsertRows(
      'categories',
      next.settings.categories.map((name, index) => categoryToRow(name, index, userId)),
      userId,
    )
    const removed = prevCategories.filter((name) => !next.settings.categories.includes(name))
    deleted += await deleteByColumn('categories', 'source_id', removed)
  }

  // Debts and goals before transactions so links always resolve after a sync.
  const prevDebts = new Map((previous?.debts ?? []).map((debt) => [debt.id, debt]))
  const nextDebtIds = new Set(next.debts.map((debt) => debt.id))
  upserted += await upsertRows(
    'debts',
    next.debts
      .filter((debt) => {
        const before = prevDebts.get(debt.id)
        return !before || !rowEqual(debtToRow(before, userId), debtToRow(debt, userId))
      })
      .map((debt) => debtToRow(debt, userId)),
    userId,
  )
  deleted += await deleteByColumn(
    'debts',
    'source_id',
    (previous?.debts ?? []).filter((debt) => !nextDebtIds.has(debt.id)).map((debt) => debt.id),
  )

  const prevGoals = new Map((previous?.goals ?? []).map((goal) => [goal.id, goal]))
  const nextGoalIds = new Set(next.goals.map((goal) => goal.id))
  upserted += await upsertRows(
    'goals',
    next.goals
      .filter((goal) => {
        const before = prevGoals.get(goal.id)
        return !before || !rowEqual(goalToRow(before, userId), goalToRow(goal, userId))
      })
      .map((goal) => goalToRow(goal, userId)),
    userId,
  )
  deleted += await deleteByColumn(
    'goals',
    'source_id',
    (previous?.goals ?? []).filter((goal) => !nextGoalIds.has(goal.id)).map((goal) => goal.id),
  )

  // Monthly budgets.
  const prevMonths = new Map((previous?.months ?? []).map((month) => [month.key, month]))
  const nextMonthKeys = new Set(next.months.map((month) => month.key))
  upserted += await upsertRows(
    'months',
    next.months
      .filter((month) => {
        const before = prevMonths.get(month.key)
        return !before || !rowEqual(monthToRow(before, userId), monthToRow(month, userId))
      })
      .map((month) => monthToRow(month, userId)),
    userId,
  )
  deleted += await deleteByColumn(
    'months',
    'month_key',
    (previous?.months ?? []).filter((month) => !nextMonthKeys.has(month.key)).map((month) => month.key),
  )

  // Saved AI reports.
  const prevReports = previous?.reports ?? {}
  const nextReports = next.reports
  upserted += await upsertRows(
    'reports',
    Object.values(nextReports)
      .filter((report) => {
        const before = prevReports[report.month]
        return !before || !rowEqual(reportToRow(before, userId), reportToRow(report, userId))
      })
      .map((report) => reportToRow(report, userId)),
    userId,
  )
  deleted += await deleteByColumn(
    'reports',
    'month_key',
    Object.keys(prevReports).filter((month) => !nextReports[month]),
  )

  // The transaction ledger: income, expenses, savings deposits and debt payments.
  const prevTx = new Map((previous?.transactions ?? []).map((tx) => [tx.id, tx]))
  const nextTxIds = new Set(next.transactions.map((tx) => tx.id))
  upserted += await upsertRows(
    'transactions',
    next.transactions
      .filter((tx) => {
        const before = prevTx.get(tx.id)
        return !before || !rowEqual(transactionToRow(before, userId), transactionToRow(tx, userId))
      })
      .map((tx) => transactionToRow(tx, userId)),
    userId,
  )
  deleted += await deleteByColumn(
    'transactions',
    'source_id',
    (previous?.transactions ?? []).filter((tx) => !nextTxIds.has(tx.id)).map((tx) => tx.id),
  )

  // Settings and preferences (never the Gemini API key).
  if (!previous || !rowEqual(settingsToRow(previous.settings, userId), settingsToRow(next.settings, userId))) {
    upserted += await upsertRows('settings', [settingsToRow(next.settings, userId)], userId)
  }

  return { upserted, deleted }
}

async function load(fallbackSettings: Settings): Promise<CloudSnapshot> {
  const userId = await requireUserId()

  const [settingsResult, monthsResult, transactionsResult, debtsResult, goalsResult, reportsResult, categoriesResult] =
    await Promise.all([
      supabase.from('bf_settings').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('bf_months').select('*').eq('user_id', userId),
      supabase.from('bf_transactions').select('*').eq('user_id', userId),
      supabase.from('bf_debts').select('*').eq('user_id', userId),
      supabase.from('bf_goals').select('*').eq('user_id', userId),
      supabase.from('bf_reports').select('*').eq('user_id', userId),
      supabase.from('bf_categories').select('*').eq('user_id', userId),
    ])

  const failures = [
    settingsResult.error && `settings: ${describeDatabaseError(settingsResult.error)}`,
    monthsResult.error && `monthly budgets: ${describeDatabaseError(monthsResult.error)}`,
    transactionsResult.error && `transactions: ${describeDatabaseError(transactionsResult.error)}`,
    debtsResult.error && `debts: ${describeDatabaseError(debtsResult.error)}`,
    goalsResult.error && `savings goals: ${describeDatabaseError(goalsResult.error)}`,
    reportsResult.error && `reports: ${describeDatabaseError(reportsResult.error)}`,
    categoriesResult.error && `categories: ${describeDatabaseError(categoriesResult.error)}`,
  ].filter(Boolean) as string[]

  if (failures.length) {
    for (const result of [settingsResult, monthsResult, transactionsResult, debtsResult, goalsResult, reportsResult, categoriesResult]) {
      if (result.error) logDatabaseError('load cloud data', result.error)
    }
    throw new Error(failures.join(' · '))
  }

  const rows: CloudRows = {
    settings: settingsResult.data ? (settingsResult.data as Row) : null,
    months: (monthsResult.data ?? []) as Row[],
    transactions: (transactionsResult.data ?? []) as Row[],
    debts: (debtsResult.data ?? []) as Row[],
    goals: (goalsResult.data ?? []) as Row[],
    reports: (reportsResult.data ?? []) as Row[],
    categories: (categoriesResult.data ?? []) as Row[],
  }

  const data = rowsToAppData(rows, fallbackSettings)
  return {
    data,
    hasSettings: !!settingsResult.data,
    hasFinancialRecords: hasFinancialRecords(data),
  }
}

async function clearAll(): Promise<void> {
  const userId = await requireUserId()
  const tables: Entity[] = ['transactions', 'debts', 'goals', 'months', 'reports', 'categories']
  for (const entity of tables) {
    const { error } = await supabase.from(TABLE_NAME[entity]).delete().eq('user_id', userId)
    if (error) {
      logDatabaseError(`reset ${TABLE_NAME[entity]}`, error)
      throw new Error(`Could not reset ${ENTITY_LABEL[entity]}: ${describeDatabaseError(error)}`)
    }
  }
}

export const cloud = {
  load,
  saveChanges,
  pushAll,
  clearAll,
}
