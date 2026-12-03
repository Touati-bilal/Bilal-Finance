import type { AppData } from '../types'
import {
  budgetVsActual,
  debtForecast,
  debtPaid,
  debtRemaining,
  getMonthStats,
  monthComparison,
  monthTransactions,
  savingsGrowthData,
  totalAccumulatedSavings,
  totalDebtRemaining,
} from './finance'
import { monthLabel } from './date'
import { AI_ENDPOINT, AI_KEY_ENDPOINT, AI_MODELS, AI_PROVIDER, GROQ_MODEL, GROQ_MODEL_LABEL } from './groq'

/**
 * Re-exported for the Settings and Analyst screens so every part of the app
 * reads the same provider catalogue.
 */
export { AI_MODELS, AI_PROVIDER, GROQ_MODEL, GROQ_MODEL_LABEL }

export const AI_SECTIONS = [
  'Monthly overview',
  'Spending analysis',
  'Good decisions',
  'Bad decisions / weaknesses',
  'Spending patterns',
  'Savings analysis',
  'Debt analysis',
  'Recommendations for next month',
  'Monthly rating',
  'Monthly conclusion',
]

export function buildPrompt(data: AppData, month: string): string {
  const stats = getMonthStats(data, month)
  const comparison = monthComparison(data, month)
  const txs = monthTransactions(data, month).map(({ type, title, amount, category, date, note }) => ({
    type,
    title,
    amount,
    category,
    date,
    note,
  }))
  const payload = {
    month: monthLabel(month),
    currency: 'MAD',
    monthlyRecord: {
      baseSalary: stats.incomeBase,
      extraIncome: stats.incomeExtra,
      totalIncome: stats.income,
      totalExpenses: stats.expenses,
      savingsDeposited: stats.savings,
      debtPayments: stats.debtPayments,
      remainingBalance: stats.remaining,
      transactionCount: stats.txCount,
      expensesByCategory: stats.categories.map((c) => ({ category: c.category, amount: c.amount })),
      savingsTarget: stats.savingsGoal,
      notes: getMonthNotes(data, month),
    },
    previousMonth: {
      expenses: comparison.previous.expenses,
      savings: comparison.previous.savings,
      remaining: comparison.previous.remaining,
    },
    budget: {
      plannedItems: getMonthStats(data, month).budgetTotal,
      plannedVsActual: budgetVsActual(data, month),
    },
    transactions: txs,
    debts: data.debts.map((d) => ({
      name: d.name,
      startingBalance: d.initialAmount,
      paidAllTime: debtPaid(data, d),
      remaining: debtRemaining(data, d),
      monthlyPayment: d.monthlyPayment,
      forecast: debtForecast(data, d),
      status: d.status,
    })),
    totalDebtRemaining: totalDebtRemaining(data),
    savings: {
      accumulatedAllTime: totalAccumulatedSavings(data),
      recentMonths: savingsGrowthData(data, month, 6).map((p) => ({ month: p.key, accumulated: p.savings })),
      goals: data.goals.map((g) => ({ name: g.name, target: g.targetAmount, targetDate: g.targetDate })),
    },
  }

  return `You are an honest, direct personal-finance analyst reviewing Bilal's real recorded finances. Analyze ONLY the JSON data below. Never invent transactions, amounts, or facts. If data is missing, say so plainly. All amounts are in Moroccan Dirham (MAD). Debt payments are a separate transaction type and are NOT counted as expenses — do not treat them as spending. Savings deposits are also separate from expenses.

Write a compact Markdown report in English using EXACTLY these 10 headings in this order, each as "## <heading>":
${AI_SECTIONS.map((s) => `- ${s}`).join('\n')}

Rules:
- Be specific: cite real categories, titles and amounts from the data.
- Be honest and critical when spending is undisciplined. Do not simply congratulate the user.
- Detect repeated purchases and categories that are over budget.
- In "Monthly rating", give a single score out of 100 and briefly justify it across spending discipline, savings, budget management, debt progress and financial decisions.
- In "Recommendations for next month", give at most 5 concrete, realistic actions in MAD.
- Keep the whole report under 900 words. No tables. No preamble or closing outside the headings.

DATA:
${JSON.stringify(payload, null, 2)}`
}

function getMonthNotes(data: AppData, month: string) {
  const record = data.months.find((m) => m.key === month)
  return {
    notes: record?.notes ?? '',
    bestDecisions: record?.bestDecisions ?? '',
    mistakes: record?.mistakes ?? '',
  }
}

export type AIConfigSource = 'session' | 'server' | null

export interface AIConfigStatus {
  configured: boolean
  source: AIConfigSource
  provider: string
  model: string
}

export interface AIConnectionTest {
  connected: true
  source: AIConfigSource
  provider: string
  model: string
}

export class AIConfigError extends Error {
  readonly code: string
  readonly status: number

  constructor(message: string, code: string, status: number) {
    super(message)
    this.name = 'AIConfigError'
    this.code = code
    this.status = status
  }
}

function parseSource(value: unknown): AIConfigSource {
  return value === 'session' || value === 'server' ? value : null
}

function parseConfig(json: unknown): AIConfigStatus {
  if (!json || typeof json !== 'object') throw new Error('The AI configuration response was not valid.')
  const value = json as Record<string, unknown>
  return {
    configured: value.configured === true,
    source: parseSource(value.source),
    provider: typeof value.provider === 'string' ? value.provider : AI_PROVIDER,
    model: typeof value.model === 'string' ? value.model : GROQ_MODEL,
  }
}

function errorFromResponse(json: unknown, response: Response): AIConfigError {
  const value = json && typeof json === 'object' ? (json as Record<string, unknown>) : {}
  const message =
    typeof value.error === 'string' && value.error.trim()
      ? value.error
      : `Groq request failed (HTTP ${response.status}).`
  return new AIConfigError(message, typeof value.code === 'string' ? value.code : 'request_failed', response.status)
}

/**
 * Reads which Groq key is active. The key itself is never returned.
 */
export async function getAIConfigStatus(signal?: AbortSignal): Promise<AIConfigStatus> {
  const response = await fetch(AI_ENDPOINT, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
    signal,
  })
  if (!response.ok) throw new Error(`Could not read the AI configuration (HTTP ${response.status}).`)
  return parseConfig(await response.json().catch(() => null))
}

/**
 * Saves the key in a Secure, HttpOnly session cookie. The browser sends it over
 * HTTPS but JavaScript can never read it back.
 */
export async function saveGroqKey(apiKey: string): Promise<AIConfigStatus> {
  const response = await fetch(AI_KEY_ENDPOINT, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ apiKey }),
  })
  const json: unknown = await response.json().catch(() => null)
  if (!response.ok) throw errorFromResponse(json, response)
  return parseConfig(json)
}

/** Validates the saved key against Groq without spending completion tokens. */
export async function testGroqConnection(): Promise<AIConnectionTest> {
  const response = await fetch(AI_KEY_ENDPOINT, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ action: 'test' }),
  })
  const json: unknown = await response.json().catch(() => null)
  if (!response.ok) throw errorFromResponse(json, response)
  const value = json && typeof json === 'object' ? (json as Record<string, unknown>) : {}
  if (value.ok !== true) throw new AIConfigError('Groq did not confirm the connection.', 'request_failed', response.status)
  return {
    connected: true,
    source: parseSource(value.source),
    provider: typeof value.provider === 'string' ? value.provider : AI_PROVIDER,
    model: typeof value.model === 'string' ? value.model : GROQ_MODEL,
  }
}

export async function clearGroqKey(): Promise<AIConfigStatus> {
  const response = await fetch(AI_KEY_ENDPOINT, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  const json: unknown = await response.json().catch(() => null)
  if (!response.ok) throw errorFromResponse(json, response)
  return parseConfig(json)
}

/** Clears the browser-session key on sign-out; never blocks sign-out. */
export async function clearGroqSessionKey(): Promise<void> {
  try {
    await fetch(AI_KEY_ENDPOINT, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
  } catch {
    /* Sign-out must continue even if the key cookie cannot be cleared. */
  }
}

/**
 * Sends the prompt to our own serverless route. Groq's API key stays in the
 * HttpOnly cookie or server environment; frontend JavaScript never reads it.
 */
export async function callGroq(prompt: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(AI_ENDPOINT, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ prompt }),
    signal,
  })
  const json: unknown = await response.json().catch(() => null)
  if (!response.ok) throw errorFromResponse(json, response)
  const text =
    json && typeof json === 'object' && 'text' in json && typeof (json as { text: unknown }).text === 'string'
      ? (json as { text: string }).text.trim()
      : ''
  if (!text) throw new Error('Groq returned an empty response. Try again.')
  return text
}
