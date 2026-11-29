import type { AppData } from '../types'
import { emptyMonthRecord, isValidBackup, seedData } from './finance'
import { START_MONTH } from './date'

const DATA_KEY = 'bilalfinance:data:v1'
const SESSION_KEY = 'bilalfinance:aikey:v1'

export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(DATA_KEY)
    if (!raw) return seedData()
    const parsed: unknown = JSON.parse(raw)
    return isValidBackup(parsed) ? normalizeData(parsed) : seedData()
  } catch {
    return seedData()
  }
}

export function saveData(data: AppData): void {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(data))
  } catch (error) {
    console.error('Could not save financial data to localStorage', error)
  }
}

/** Fills in fields from older/partial backups without discarding real records. */
export function normalizeData(raw: AppData): AppData {
  const base = seedData()
  const settings = { ...base.settings, ...raw.settings }
  settings.defaultBudgetItems = Array.isArray(raw.settings?.defaultBudgetItems)
    ? raw.settings.defaultBudgetItems
    : base.settings.defaultBudgetItems
  settings.categories = Array.isArray(raw.settings?.categories) ? raw.settings.categories : base.settings.categories
  const months = Array.isArray(raw.months) ? [...raw.months] : []
  if (!months.some((m) => m.key === START_MONTH)) months.push(emptyMonthRecord(START_MONTH, { settings }))
  return {
    version: 1,
    settings,
    months,
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    debts: Array.isArray(raw.debts) ? raw.debts : [],
    goals: Array.isArray(raw.goals) ? raw.goals : [],
    reports: raw.reports && typeof raw.reports === 'object' ? raw.reports : {},
  }
}

export function loadSessionKey(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveSessionKey(key: string): void {
  try {
    if (key) sessionStorage.setItem(SESSION_KEY, key)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch (error) {
    console.error('Could not update session storage', error)
  }
}
