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
import { DEFAULT_GEMINI_MODEL, GEMINI_MODELS, isGeminiModel, normalizeGeminiModelId, repairGeminiModel } from './gemini'

/**
 * Re-exported for the Settings and Analyst screens so every part of the app
 * reads the same Gemini-only catalogue.
 */
export { DEFAULT_GEMINI_MODEL, GEMINI_MODELS }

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

export interface GeminiResult {
  text: string
}

export async function callGemini(apiKey: string, model: string, prompt: string, signal?: AbortSignal): Promise<string> {
  if (!apiKey.trim()) throw new Error('No Gemini API key is configured. Add one in Settings → AI.')
  const requested = normalizeGeminiModelId(model)
  if (requested && !isGeminiModel(requested)) {
    throw new Error(
      `"${model}" is not a Google Gemini model. Bilal Finance only supports Gemini models; pick one in Settings → AI.`,
    )
  }
  const safeModel = requested || repairGeminiModel(model) || DEFAULT_GEMINI_MODEL
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
    signal,
  })
  const json: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      json && typeof json === 'object' && 'error' in json && json.error && typeof json.error === 'object' && 'message' in json.error
        ? String((json.error as { message: unknown }).message)
        : `Request failed with HTTP ${response.status}`
    throw new Error(describeError(message, response.status))
  }
  const text = extractText(json)
  if (!text) throw new Error('Gemini returned an empty response. Try again or choose another model.')
  return text
}

function extractText(json: unknown): string {
  if (!json || typeof json !== 'object') return ''
  const candidates = (json as { candidates?: unknown }).candidates
  if (!Array.isArray(candidates)) return ''
  return candidates
    .map((c) => {
      if (!c || typeof c !== 'object') return ''
      const parts = (c as { content?: { parts?: unknown } }).content?.parts
      if (!Array.isArray(parts)) return ''
      return parts.map((p) => (p && typeof p === 'object' && 'text' in p ? String((p as { text: unknown }).text ?? '') : '')).join('')
    })
    .join('\n')
    .trim()
}

function describeError(message: string, status: number): string {
  const lower = message.toLowerCase()
  if (status === 400 && lower.includes('api key')) return 'Invalid or missing API key. Check the key in Settings → AI.'
  if (status === 403) return 'Access denied. Check that the Gemini API is enabled for your key and that the model is available to you.'
  if (status === 404) return `Model not found. Choose another model in Settings → AI (for example ${DEFAULT_GEMINI_MODEL}).`
  if (status === 429) return 'Rate limit reached or free quota exhausted. Wait a moment or try a different model.'
  return message || `Gemini request failed (HTTP ${status}).`
}
