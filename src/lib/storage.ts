import type { AppData } from '../types'
import { emptyMonthRecord, isValidBackup, reconcileDebtStatuses, seedData } from './finance'
import { START_MONTH } from './date'
import { repairGeminiModel } from './gemini'

const DATA_KEY = 'bilalfinance:data:v1'
const SESSION_KEY = 'bilalfinance:aikey:v1'
const PRE_CLOUD_BACKUP_KEY = 'bilalfinance:precloud-backup:v1'
const LAST_SYNCED_PREFIX = 'bilalfinance:lastsynced:'
const OWNER_KEY = 'bilalfinance:owner:v1'

/** True when this browser already has real app data (not the first-run seed). */
export function hasStoredData(): boolean {
  try {
    return localStorage.getItem(DATA_KEY) !== null
  } catch {
    return false
  }
}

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

/**
 * Keeps a one-time copy of this browser's data before cloud data replaces it.
 * The backup is never deleted automatically, so a first cloud sign-in can
 * never destroy local records. It can be merged back from Settings.
 */
export function savePreCloudBackup(data: AppData): void {
  try {
    if (localStorage.getItem(PRE_CLOUD_BACKUP_KEY) === null) {
      localStorage.setItem(PRE_CLOUD_BACKUP_KEY, JSON.stringify(data))
    }
  } catch (error) {
    console.error('Could not save the local pre-cloud backup', error)
  }
}

export function loadPreCloudBackup(): AppData | null {
  try {
    const raw = localStorage.getItem(PRE_CLOUD_BACKUP_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isValidBackup(parsed) ? normalizeData(parsed) : null
  } catch {
    return null
  }
}

export function hasPreCloudBackup(): boolean {
  return loadPreCloudBackup() !== null
}

/**
 * The exact cloud state this browser last confirmed, per account. Written after
 * every successful sync so a reload can replay edits that were made while the
 * connection was failing instead of discarding them.
 */
export function loadLastSynced(userId: string): AppData | null {
  try {
    const raw = localStorage.getItem(`${LAST_SYNCED_PREFIX}${userId}:v1`)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isValidBackup(parsed) ? normalizeData(parsed) : null
  } catch {
    return null
  }
}

export function saveLastSynced(userId: string, data: AppData): void {
  try {
    localStorage.setItem(`${LAST_SYNCED_PREFIX}${userId}:v1`, JSON.stringify(data))
  } catch (error) {
    console.error('Could not remember the last synced state', error)
  }
}

export function clearLastSynced(userId: string): void {
  try {
    localStorage.removeItem(`${LAST_SYNCED_PREFIX}${userId}:v1`)
  } catch {
    /* private browsing can block storage */
  }
}

/**
 * Which account this browser's offline copy belongs to. Prevents one account's
 * records from being imported into a different account on a shared device.
 */
export function getLocalOwner(): string {
  try {
    return localStorage.getItem(OWNER_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setLocalOwner(userId: string): void {
  try {
    localStorage.setItem(OWNER_KEY, userId)
  } catch {
    /* private browsing can block storage */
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
  // Older builds stored a made-up model id. Repair it on load so every request
  // goes to a real Google Gemini model; callGemini still refuses non-Gemini ids.
  settings.geminiModel = repairGeminiModel(settings.geminiModel)
  const months = Array.isArray(raw.months) ? [...raw.months] : []
  if (!months.some((m) => m.key === START_MONTH)) months.push(emptyMonthRecord(START_MONTH, { settings }))
  return reconcileDebtStatuses({
    version: 1,
    settings,
    months,
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    debts: Array.isArray(raw.debts) ? raw.debts : [],
    goals: Array.isArray(raw.goals) ? raw.goals : [],
    reports: raw.reports && typeof raw.reports === 'object' ? raw.reports : {},
  })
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
