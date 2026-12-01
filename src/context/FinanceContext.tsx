import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppData, Debt, MonthRecord, SavingsGoal, Settings, Transaction } from '../types'
import { defaultMonthKey } from '../lib/date'
import { emptyMonthRecord } from '../lib/finance'
import { loadData, loadSessionKey, saveData, saveSessionKey } from '../lib/storage'
import { uid } from '../lib/format'
import { useAuth } from './AuthContext'
import { cloud } from '../lib/cloudSync'
import { supabase } from '../lib/supabase'

const MONTH_KEY = 'bilalfinance:selectedMonth'

export type SyncStatus = 'offline' | 'loading' | 'synced' | 'syncing' | 'error'

export interface Toast {
  id: string
  message: string
  tone: 'success' | 'error' | 'info'
}

interface FinanceContextValue {
  data: AppData
  selectedMonth: string
  setSelectedMonth: (month: string) => void
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void
  updateTransaction: (id: string, patch: Partial<Transaction>) => void
  deleteTransaction: (id: string) => void
  addDebt: (debt: Omit<Debt, 'id' | 'createdAt'>) => void
  updateDebt: (id: string, patch: Partial<Debt>) => void
  deleteDebt: (id: string) => void
  addGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt'>) => void
  updateGoal: (id: string, patch: Partial<SavingsGoal>) => void
  deleteGoal: (id: string) => void
  updateMonth: (month: string, patch: Partial<MonthRecord>) => void
  updateSettings: (patch: Partial<Settings>) => void
  renameCategory: (from: string, to: string) => void
  saveReport: (month: string, content: string, model: string) => void
  clearReport: (month: string) => void
  importData: (data: AppData) => void
  resetData: () => void
  getApiKey: () => string
  setApiKey: (key: string) => void
  setAIStorage: (storage: Settings['aiKeyStorage']) => void
  toasts: Toast[]
  notify: (message: string, tone?: Toast['tone']) => void
  dismissToast: (id: string) => void
  syncStatus: SyncStatus
  migrateLocalToCloud: () => Promise<void>
  refreshFromCloud: () => Promise<void>
}

const FinanceContext = createContext<FinanceContextValue | null>(null)

function readSelectedMonth(): string {
  try {
    const stored = localStorage.getItem(MONTH_KEY)
    return stored && /^\d{4}-\d{2}$/.test(stored) ? stored : defaultMonthKey()
  } catch {
    return defaultMonthKey()
  }
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const [data, setData] = useState<AppData>(loadData)
  const [selectedMonth, setMonth] = useState<string>(readSelectedMonth)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(status === 'authenticated' ? 'loading' : 'offline')
  const lastPushed = useRef<string>('')
  const appliedRemote = useRef(false)

  const isCloud = status === 'authenticated'

  // Always keep a local copy for offline access and migration safety.
  useEffect(() => saveData(data), [data])

  useEffect(() => {
    try {
      localStorage.setItem(MONTH_KEY, selectedMonth)
    } catch {
      /* private browsing can block storage */
    }
    setData((current) =>
      current.months.some((m) => m.key === selectedMonth)
        ? current
        : { ...current, months: [...current.months, emptyMonthRecord(selectedMonth, current)] },
    )
  }, [selectedMonth])

  const notify = useCallback((message: string, tone: Toast['tone'] = 'success') => {
    const id = uid('toast')
    setToasts((current) => [...current, { id, message, tone }])
    window.setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 3800)
  }, [])

  const dismissToast = useCallback((id: string) => setToasts((current) => current.filter((t) => t.id !== id)), [])

  // Load cloud data when authenticated.
  const refreshFromCloud = useCallback(async () => {
    if (status !== 'authenticated') return
    setSyncStatus((s) => (s === 'offline' ? 'loading' : s))
    try {
      const remote = await cloud.load()
      if (!remote) return
      appliedRemote.current = true
      setData((current) => {
        // Preserve the local-only Gemini key; it is never stored in the cloud.
        return {
          ...remote,
          settings: { ...remote.settings, aiApiKey: current.settings.aiApiKey, aiKeyStorage: current.settings.aiKeyStorage },
        }
      })
      lastPushed.current = JSON.stringify(remote)
      setSyncStatus('synced')
    } catch (err) {
      setSyncStatus('error')
      notify(err instanceof Error ? err.message : 'Cloud sync failed', 'error')
    }
  }, [status, notify])

  useEffect(() => {
    if (status === 'authenticated') {
      refreshFromCloud()
    } else {
      setSyncStatus('offline')
      appliedRemote.current = false
    }
  }, [status, refreshFromCloud])

  // Realtime: subscribe to all finance tables; reload when another device changes data.
  useEffect(() => {
    if (status !== 'authenticated') return
    const channel = supabase
      .channel('bilalfinance-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_transactions' }, () => refreshFromCloud())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_debts' }, () => refreshFromCloud())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_goals' }, () => refreshFromCloud())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_months' }, () => refreshFromCloud())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_settings' }, () => refreshFromCloud())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_reports' }, () => refreshFromCloud())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [status, refreshFromCloud])

  // Push local changes to the cloud after a short debounce.
  useEffect(() => {
    if (!isCloud || appliedRemote.current) {
      if (appliedRemote.current && JSON.stringify(data) === lastPushed.current) {
        appliedRemote.current = false
      }
      return
    }
    const serialized = JSON.stringify(data)
    if (serialized === lastPushed.current) return
    const timer = window.setTimeout(async () => {
      setSyncStatus('syncing')
      try {
        await cloud.pushAll(data)
        lastPushed.current = serialized
        setSyncStatus('synced')
      } catch (err) {
        setSyncStatus('error')
        notify(err instanceof Error ? err.message : 'Could not sync changes', 'error')
      }
    }, 700)
    return () => window.clearTimeout(timer)
  }, [data, isCloud, notify])

  const migrateLocalToCloud = useCallback(async () => {
    if (status !== 'authenticated') throw new Error('Sign in first')
    setSyncStatus('syncing')
    try {
      await cloud.pushAll(data)
      lastPushed.current = JSON.stringify(data)
      setSyncStatus('synced')
      notify('Local data imported to your cloud account.', 'success')
    } catch (err) {
      setSyncStatus('error')
      notify(err instanceof Error ? err.message : 'Migration failed', 'error')
      throw err
    }
  }, [status, data, notify])

  const value = useMemo<FinanceContextValue>(
    () => ({
      data,
      selectedMonth,
      setSelectedMonth: setMonth,
      addTransaction: (tx) =>
        setData((current) => ({
          ...current,
          transactions: [...current.transactions, { ...tx, id: uid('tx'), createdAt: new Date().toISOString() }],
        })),
      updateTransaction: (id, patch) =>
        setData((current) => ({
          ...current,
          transactions: current.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),
      deleteTransaction: (id) =>
        setData((current) => ({ ...current, transactions: current.transactions.filter((t) => t.id !== id) })),
      addDebt: (debt) =>
        setData((current) => ({
          ...current,
          debts: [...current.debts, { ...debt, id: uid('debt'), createdAt: new Date().toISOString() }],
        })),
      updateDebt: (id, patch) =>
        setData((current) => ({ ...current, debts: current.debts.map((d) => (d.id === id ? { ...d, ...patch } : d)) })),
      deleteDebt: (id) =>
        setData((current) => ({
          ...current,
          debts: current.debts.filter((d) => d.id !== id),
          transactions: current.transactions.map((t) => (t.debtId === id ? { ...t, debtId: undefined } : t)),
        })),
      addGoal: (goal) =>
        setData((current) => ({
          ...current,
          goals: [...current.goals, { ...goal, id: uid('goal'), createdAt: new Date().toISOString() }],
        })),
      updateGoal: (id, patch) =>
        setData((current) => ({ ...current, goals: current.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) })),
      deleteGoal: (id) =>
        setData((current) => ({
          ...current,
          goals: current.goals.filter((g) => g.id !== id),
          transactions: current.transactions.map((t) => (t.goalId === id ? { ...t, goalId: undefined } : t)),
        })),
      updateMonth: (month, patch) =>
        setData((current) => {
          const existing = current.months.find((m) => m.key === month) ?? emptyMonthRecord(month, current)
          return {
            ...current,
            months: current.months.some((m) => m.key === month)
              ? current.months.map((m) => (m.key === month ? { ...m, ...patch } : m))
              : [...current.months, { ...existing, ...patch }],
          }
        }),
      updateSettings: (patch) => setData((current) => ({ ...current, settings: { ...current.settings, ...patch } })),
      renameCategory: (from, to) =>
        setData((current) => ({
          ...current,
          settings: {
            ...current.settings,
            categories: current.settings.categories.map((c) => (c === from ? to : c)),
            defaultBudgetItems: current.settings.defaultBudgetItems.map((i) => (i.category === from ? { ...i, category: to } : i)),
          },
          transactions: current.transactions.map((t) => (t.category === from ? { ...t, category: to } : t)),
          months: current.months.map((m) => ({
            ...m,
            budgetItems: m.budgetItems.map((i) => (i.category === from ? { ...i, category: to } : i)),
          })),
        })),
      saveReport: (month, content, model) =>
        setData((current) => ({
          ...current,
          reports: {
            ...current.reports,
            [month]: { month, content, model, generatedAt: new Date().toISOString() },
          },
        })),
      clearReport: (month) =>
        setData((current) => {
          const reports = { ...current.reports }
          delete reports[month]
          return { ...current, reports }
        }),
      importData: (incoming) => {
        setData(incoming)
        setMonth(incoming.months.map((m) => m.key).sort().at(-1) ?? defaultMonthKey())
      },
      resetData: () => {
        setData((current) => ({
          ...current,
          transactions: [],
          debts: [],
          goals: [],
          reports: {},
          months: [emptyMonthRecord('2026-12', current)],
        }))
        setMonth('2026-12')
        saveSessionKey('')
      },
      getApiKey: () =>
        data.settings.aiKeyStorage === 'session' ? loadSessionKey() : data.settings.aiApiKey || '',
      setApiKey: (key) => {
        saveSessionKey(data.settings.aiKeyStorage === 'session' ? key : '')
        setData((current) => ({
          ...current,
          settings: { ...current.settings, aiApiKey: current.settings.aiKeyStorage === 'session' ? '' : key },
        }))
      },
      setAIStorage: (storage) => {
        setData((current) => {
          const key = storage === 'session' ? current.settings.aiApiKey || '' : loadSessionKey()
          saveSessionKey(storage === 'session' ? key : '')
          return {
            ...current,
            settings: { ...current.settings, aiKeyStorage: storage, aiApiKey: storage === 'local' ? key : '' },
          }
        })
      },
      toasts,
      notify,
      dismissToast,
      syncStatus,
      migrateLocalToCloud,
      refreshFromCloud,
    }),
    [data, selectedMonth, toasts, notify, dismissToast, syncStatus, migrateLocalToCloud, refreshFromCloud],
  )

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext)
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider')
  return ctx
}
