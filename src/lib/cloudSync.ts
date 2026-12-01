import { supabase } from './supabase'
import type { AppData, BudgetItem, Debt, MonthRecord, SavedReport, SavingsGoal, Settings, Transaction, TxType } from '../types'
import { defaultMonthKey } from './date'

type Row = Record<string, unknown>

const num = (v: unknown): number => Number(v ?? 0)
const str = (v: unknown): string => String(v ?? '')

function toAppData(
  settingsRows: Row[],
  monthRows: Row[],
  txRows: Row[],
  debtRows: Row[],
  goalRows: Row[],
  reportRows: Row[],
): AppData {
  const s = settingsRows[0] ?? {}
  const settings: Settings = {
    monthlySalary: num(s.monthly_salary),
    currency: 'MAD',
    categories: Array.isArray(s.categories) ? (s.categories as string[]) : [],
    defaultBudgetItems: Array.isArray(s.default_budget_items) ? (s.default_budget_items as BudgetItem[]) : [],
    defaultSavingsGoal: num(s.default_savings_goal),
    geminiModel: str(s.gemini_model) || 'gemini-3.8-flash',
    aiKeyStorage: s.ai_key_storage === 'local' ? 'local' : 'session',
    aiApiKey: '', // never loaded from cloud
  }

  const transactions: Transaction[] = txRows.map((r) => ({
    id: str(r.id),
    type: str(r.type) as TxType,
    title: str(r.title),
    amount: num(r.amount),
    category: str(r.category),
    date: str(r.transaction_date),
    note: str(r.note),
    debtId: r.debt_id ? str(r.debt_id) : undefined,
    goalId: r.goal_id ? str(r.goal_id) : undefined,
    createdAt: str(r.created_at),
  }))

  const debts: Debt[] = debtRows.map((r) => ({
    id: str(r.id),
    name: str(r.name),
    initialAmount: num(r.initial_amount),
    monthlyPayment: num(r.monthly_payment),
    startDate: str(r.start_date),
    expectedEndDate: str(r.expected_end_date),
    creditor: str(r.creditor),
    notes: str(r.notes),
    status: r.status === 'completed' ? 'completed' : 'active',
    createdAt: str(r.created_at),
  }))

  const goals: SavingsGoal[] = goalRows.map((r) => ({
    id: str(r.id),
    name: str(r.name),
    targetAmount: num(r.target_amount),
    creationDate: str(r.creation_date),
    targetDate: str(r.target_date),
    notes: str(r.notes),
    status: ['completed', 'paused'].includes(str(r.status)) ? (r.status as SavingsGoal['status']) : 'active',
    createdAt: str(r.created_at),
  }))

  const months: MonthRecord[] = monthRows.map((r) => ({
    key: str(r.month_key),
    income: num(r.income),
    savingsGoal: num(r.savings_goal),
    notes: str(r.notes),
    bestDecisions: str(r.best_decisions),
    mistakes: str(r.mistakes),
    budgetItems: Array.isArray(r.budget_items) ? (r.budget_items as BudgetItem[]) : [],
  }))

  const reports: Record<string, SavedReport> = {}
  reportRows.forEach((r) => {
    const month = str(r.month_key)
    reports[month] = { month, content: str(r.content), model: str(r.model), generatedAt: str(r.generated_at) }
  })

  return {
    version: 1,
    settings,
    months,
    transactions,
    debts,
    goals,
    reports,
  }
}

function sourceId(id: string): string {
  return id
}

export const cloud = {
  /** Fetch all Bilal Finance data for the authenticated user. */
  async load(): Promise<AppData | null> {
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) return null

    const [s, m, t, d, g, r] = await Promise.all([
      supabase.from('bf_settings').select('*').eq('user_id', auth.user.id).maybeSingle(),
      supabase.from('bf_months').select('*').eq('user_id', auth.user.id),
      supabase.from('bf_transactions').select('*').eq('user_id', auth.user.id),
      supabase.from('bf_debts').select('*').eq('user_id', auth.user.id),
      supabase.from('bf_goals').select('*').eq('user_id', auth.user.id),
      supabase.from('bf_reports').select('*').eq('user_id', auth.user.id),
    ])
    const errors = [s.error, m.error, t.error, d.error, g.error, r.error].filter(Boolean)
    if (errors.length) throw new Error(errors.map((e) => e?.message).join(', '))

    return toAppData(
      s.data ? [s.data as Row] : [],
      (m.data ?? []) as Row[],
      (t.data ?? []) as Row[],
      (d.data ?? []) as Row[],
      (g.data ?? []) as Row[],
      (r.data ?? []) as Row[],
    )
  },

  /** Replace all cloud data with the provided local data (used by migration). Uses upserts so duplicates are avoided. */
  async pushAll(data: AppData): Promise<void> {
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) throw new Error('Not authenticated')
    const uid = auth.user.id

    const settingsRow = {
      user_id: uid,
      monthly_salary: data.settings.monthlySalary,
      default_savings_goal: data.settings.defaultSavingsGoal,
      categories: data.settings.categories,
      default_budget_items: data.settings.defaultBudgetItems,
      gemini_model: data.settings.geminiModel,
      ai_key_storage: data.settings.aiKeyStorage,
      selected_month: defaultMonthKey(),
      updated_at: new Date().toISOString(),
    }
    const { error: sErr } = await supabase.from('bf_settings').upsert(settingsRow, { onConflict: 'user_id' })
    if (sErr) throw sErr

    if (data.transactions.length) {
      const rows = data.transactions.map((t) => ({
        id: t.id,
        user_id: uid,
        type: t.type,
        title: t.title,
        amount: t.amount,
        category: t.category,
        note: t.note,
        transaction_date: t.date,
        debt_id: t.debtId || null,
        goal_id: t.goalId || null,
        created_at: t.createdAt,
        source_id: sourceId(t.id),
      }))
      const { error } = await supabase.from('bf_transactions').upsert(rows, { onConflict: 'user_id,source_id' })
      if (error) throw error
    }

    if (data.debts.length) {
      const rows = data.debts.map((d) => ({
        id: d.id,
        user_id: uid,
        name: d.name,
        initial_amount: d.initialAmount,
        monthly_payment: d.monthlyPayment,
        start_date: d.startDate,
        expected_end_date: d.expectedEndDate,
        creditor: d.creditor,
        notes: d.notes,
        status: d.status,
        created_at: d.createdAt,
        source_id: sourceId(d.id),
      }))
      const { error } = await supabase.from('bf_debts').upsert(rows, { onConflict: 'user_id,source_id' })
      if (error) throw error
    }

    if (data.goals.length) {
      const rows = data.goals.map((g) => ({
        id: g.id,
        user_id: uid,
        name: g.name,
        target_amount: g.targetAmount,
        creation_date: g.creationDate,
        target_date: g.targetDate,
        notes: g.notes,
        status: g.status,
        created_at: g.createdAt,
        source_id: sourceId(g.id),
      }))
      const { error } = await supabase.from('bf_goals').upsert(rows, { onConflict: 'user_id,source_id' })
      if (error) throw error
    }

    if (data.months.length) {
      const rows = data.months.map((m) => ({
        user_id: uid,
        month_key: m.key,
        income: m.income,
        savings_goal: m.savingsGoal,
        notes: m.notes,
        best_decisions: m.bestDecisions,
        mistakes: m.mistakes,
        budget_items: m.budgetItems,
      }))
      const { error } = await supabase.from('bf_months').upsert(rows, { onConflict: 'user_id,month_key' })
      if (error) throw error
    }

    const reports = Object.values(data.reports)
    if (reports.length) {
      const rows = reports.map((r) => ({
        user_id: uid,
        month_key: r.month,
        content: r.content,
        model: r.model,
        generated_at: r.generatedAt,
      }))
      const { error } = await supabase.from('bf_reports').upsert(rows, { onConflict: 'user_id,month_key' })
      if (error) throw error
    }
  },

  /** Clear all Bilal Finance cloud data for the current user (used by reset). */
  async clearAll(): Promise<void> {
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) return
    const uid = auth.user.id
    await Promise.all([
      supabase.from('bf_transactions').delete().eq('user_id', uid),
      supabase.from('bf_debts').delete().eq('user_id', uid),
      supabase.from('bf_goals').delete().eq('user_id', uid),
      supabase.from('bf_months').delete().eq('user_id', uid),
      supabase.from('bf_reports').delete().eq('user_id', uid),
    ])
  },
}
