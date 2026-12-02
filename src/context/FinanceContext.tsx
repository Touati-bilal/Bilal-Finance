import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppData, Debt, MonthRecord, SavingsGoal, Settings, Transaction } from '../types'
import { defaultMonthKey } from '../lib/date'
import { emptyMonthRecord, reconcileDebtStatuses } from '../lib/finance'
import {
  getLocalOwner,
  hasPreCloudBackup,
  hasStoredData,
  loadData,
  loadLastSynced,
  loadPreCloudBackup,
  loadSessionKey,
  saveData,
  saveLastSynced,
  savePreCloudBackup,
  saveSessionKey,
  setLocalOwner,
} from '../lib/storage'
import { uid } from '../lib/format'
import { useAuth } from './AuthContext'
import { cloud, cloudDataEqual } from '../lib/cloudSync'
import { hasRealUserData, isSeedOnlyData } from '../lib/cloudSchema'
import { supabase } from '../lib/supabase'

const MONTH_KEY = 'bilalfinance:selectedMonth'
const SYNC_DEBOUNCE_MS = 700
const RETRY_DELAY_MS = 4000
const MAX_RETRY_DELAY_MS = 60000

export type SyncStatus = 'offline' | 'loading' | 'saving' | 'saved' | 'error'

export interface Toast {
  id: string
  message: string
  tone: 'success' | 'error' | 'info'
}

interface FinanceContextValue {
  data: AppData
  selectedMonth: string
  setSelectedMonth: (month: string) => void
  /** Each mutation resolves true only after Supabase confirms the write. */
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => Promise<boolean>
  updateTransaction: (id: string, patch: Partial<Transaction>) => Promise<boolean>
  deleteTransaction: (id: string) => Promise<boolean>
  addDebt: (debt: Omit<Debt, 'id' | 'createdAt'>) => Promise<boolean>
  updateDebt: (id: string, patch: Partial<Debt>) => Promise<boolean>
  deleteDebt: (id: string) => Promise<boolean>
  addGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt'>) => Promise<boolean>
  updateGoal: (id: string, patch: Partial<SavingsGoal>) => Promise<boolean>
  deleteGoal: (id: string) => Promise<boolean>
  updateMonth: (month: string, patch: Partial<MonthRecord>) => Promise<boolean>
  updateSettings: (patch: Partial<Settings>) => Promise<boolean>
  renameCategory: (from: string, to: string) => Promise<boolean>
  saveReport: (month: string, content: string, model: string) => Promise<boolean>
  clearReport: (month: string) => Promise<boolean>
  importData: (data: AppData) => Promise<boolean>
  resetData: () => Promise<boolean>
  getApiKey: () => string
  setApiKey: (key: string) => void
  setAIStorage: (storage: Settings['aiKeyStorage']) => void
  toasts: Toast[]
  notify: (message: string, tone?: Toast['tone']) => void
  dismissToast: (id: string) => void
  syncStatus: SyncStatus
  syncError: string
  retrySync: () => void
  migrateLocalToCloud: () => Promise<void>
  refreshFromCloud: () => Promise<void>
  hasLocalBackup: boolean
  mergeLocalBackup: () => Promise<void>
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
  const { status, user } = useAuth()
  const [hadStoredData] = useState(hasStoredData)
  const [data, setData] = useState<AppData>(loadData)
  const [selectedMonth, setMonth] = useState<string>(readSelectedMonth)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(status === 'authenticated' ? 'loading' : 'offline')
  const [syncError, setSyncError] = useState('')
  const [hasLocalBackup, setHasLocalBackup] = useState(hasPreCloudBackup)
  const [hydrationTick, setHydrationTick] = useState(0)

  const dataRef = useRef(data)
  const lastSyncedRef = useRef<AppData | null>(null)
  const hydratedRef = useRef(false)
  const hydratingRef = useRef(false)
  const syncChainRef = useRef<Promise<unknown>>(Promise.resolve())
  const pendingTargetRef = useRef<AppData | null>(null)
  const failedTargetRef = useRef<AppData | null>(null)
  const retryTimerRef = useRef<number | null>(null)
  const retryDelayRef = useRef(RETRY_DELAY_MS)
  const lastPushAtRef = useRef(0)
  const lastErrorRef = useRef('')
  const mountedRef = useRef(true)

  const isCloud = status === 'authenticated'

  const setSelectedMonth = useCallback((month: string) => {
    if (!/^\d{4}-\d{2}$/.test(month)) return
    setMonth(month)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Always keep a local copy for offline access and migration safety.
  useEffect(() => {
    dataRef.current = data
    saveData(data)
  }, [data])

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

  /**
   * Persists the difference between the last confirmed cloud state and the
   * newest local state. Syncs are serialized through a promise chain so two
   * saves can never overlap. Only shows "Saved" after Supabase confirms the
   * write; failures keep the data locally and retry with backoff.
   */
  const runSyncRef = useRef<() => Promise<boolean>>(async () => false)
  const runSync = useCallback((): Promise<boolean> => {
    if (status !== 'authenticated') return Promise.resolve(false)

    const run = syncChainRef.current.then(async () => {
      if (!mountedRef.current || !hydratedRef.current) return false
      // Always upload the newest local state, even if a change happened while
      // an earlier save was in flight.
      const next = dataRef.current
      const base = lastSyncedRef.current
      if (base && cloudDataEqual(base, next)) {
        setSyncStatus('saved')
        return true
      }

      setSyncStatus('saving')
      try {
        await cloud.saveChanges(base, next)
        lastSyncedRef.current = next
        if (user?.id) saveLastSynced(user.id, next)
        lastPushAtRef.current = Date.now()
        retryDelayRef.current = RETRY_DELAY_MS
        lastErrorRef.current = ''
        setSyncError('')
        setSyncStatus('saved')
        if (retryTimerRef.current !== null) {
          window.clearTimeout(retryTimerRef.current)
          retryTimerRef.current = null
        }
        return true
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not save changes to Supabase.'
        const isNewError = lastErrorRef.current !== message
        lastErrorRef.current = message
        setSyncError(message)
        setSyncStatus('error')
        if (isNewError) notify(`Could not save changes. ${message}`, 'error')
        if (retryTimerRef.current === null) {
          const delay = retryDelayRef.current
          retryDelayRef.current = Math.min(delay * 2, MAX_RETRY_DELAY_MS)
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null
            if (mountedRef.current) void runSyncRef.current()
          }, delay)
        }
        return false
      }
    })

    syncChainRef.current = run.catch(() => false)
    return run
  }, [status, notify, user?.id])

  useEffect(() => {
    runSyncRef.current = runSync
  }, [runSync])

  const reportSyncError = useCallback(
    (err: unknown, fallback: string) => {
      const message = err instanceof Error ? err.message : fallback
      lastErrorRef.current = message
      setSyncError(message)
      setSyncStatus('error')
      notify(message, 'error')
      return message
    },
    [notify],
  )

  /**
   * Uploads this device's local data. When the cloud only contains starter /
   * seed data, a diff against that snapshot is used so cloud-only starter rows
   * are removed instead of resurrecting something the user deleted locally.
   */
  const importLocalData = useCallback(
    async (local: AppData, previous: AppData | null, hasSettings: boolean) => {
      if (previous && hasSettings) await cloud.saveChanges(previous, local)
      else await cloud.pushAll(local)
    },
    [],
  )

  // Initial sign-in: decide between uploading this device's data and adopting
  // the cloud copy. A pre-cloud backup is kept whenever cloud data wins.
  const hydrate = useCallback(async () => {
    if (status !== 'authenticated' || hydratingRef.current) return
    const userId = user?.id
    if (!userId) return
    hydratingRef.current = true
    hydratedRef.current = false
    setSyncStatus('loading')
    setSyncError('')
    lastErrorRef.current = ''
    try {
      const local = dataRef.current
      const owner = getLocalOwner()
      const sameOwner = !owner || owner === userId
      const persist = (next: AppData) => {
        saveLastSynced(userId, next)
        setLocalOwner(userId)
      }

      // Replay edits that could not be saved before the page was reloaded. The
      // persisted snapshot is the last confirmed cloud state, so the diff only
      // contains this device's pending work.
      const pendingBase = sameOwner ? loadLastSynced(userId) : null
      if (pendingBase && !cloudDataEqual(pendingBase, local)) {
        try {
          await cloud.saveChanges(pendingBase, local)
        } catch (err) {
          reportSyncError(err, 'Could not upload changes saved on this device. They are still safe here.')
          return
        }
      }

      const snapshot = await cloud.load(local.settings)
      if (!mountedRef.current) return

      const cloudHasRealData = snapshot.hasFinancialRecords && !isSeedOnlyData(snapshot.data)
      const localHasRealData = sameOwner && hadStoredData && hasRealUserData(local)
      const untouchedCloud =
        !snapshot.hasFinancialRecords &&
        (!snapshot.hasSettings ||
          (snapshot.data.settings.monthlySalary === 0 && snapshot.data.settings.categories.length === 0))

      if (untouchedCloud && sameOwner) {
        // First ever sign-in for this cloud account: upload this device's data.
        await importLocalData(local, snapshot.hasSettings ? snapshot.data : null, snapshot.hasSettings)
        lastSyncedRef.current = local
        persist(local)
        hydratedRef.current = true
        setSyncStatus('saved')
        notify('Your Bilal Finance data is now saved to the cloud.', 'success')
        return
      }

      if (localHasRealData && !cloudHasRealData) {
        // The cloud only has starter data but this browser has real records.
        savePreCloudBackup(local)
        setHasLocalBackup(true)
        await importLocalData(local, snapshot.data, snapshot.hasSettings)
        lastSyncedRef.current = local
        persist(local)
        hydratedRef.current = true
        setSyncStatus('saved')
        notify('Existing local records were imported to your cloud account.', 'success')
        return
      }

      // Any later device (or another account on a shared browser) uses the
      // cloud as the source of truth. Keep a backup only when this browser
      // actually had records worth preserving.
      const localHasSomethingToKeep = sameOwner && hadStoredData && hasRealUserData(local)
      if (localHasSomethingToKeep && !cloudDataEqual(snapshot.data, local)) {
        savePreCloudBackup(local)
        setHasLocalBackup(true)
      }
      if (!sameOwner) saveSessionKey('')

      const base: AppData = snapshot.hasSettings
        ? snapshot.data
        : { ...snapshot.data, settings: { ...local.settings, aiApiKey: '' } }
      const merged: AppData = {
        ...base,
        settings: {
          ...base.settings,
          aiApiKey: sameOwner ? local.settings.aiApiKey : '',
          aiKeyStorage: sameOwner ? local.settings.aiKeyStorage : 'session',
        },
      }

      // A missing settings row is repaired with this device's settings.
      if (!snapshot.hasSettings) await cloud.pushAll({ ...base, settings: local.settings })

      // Recompute completion from the loaded ledger. Keep the raw cloud copy as
      // the sync base, so a legacy row whose saved status disagrees with its
      // payments is corrected and uploaded by the debounced save.
      const reconciled = reconcileDebtStatuses(merged)
      lastSyncedRef.current = merged
      dataRef.current = reconciled
      persist(merged)
      hydratedRef.current = true
      setData(reconciled)
      setSyncStatus(cloudDataEqual(merged, reconciled) ? 'saved' : 'saving')
      if (localHasSomethingToKeep) {
        notify(
          'Cloud data loaded. This device’s previous local data is kept as a backup you can merge from Settings.',
          'info',
        )
      }
    } catch (err) {
      reportSyncError(err, 'Could not load your cloud data.')
    } finally {
      hydratingRef.current = false
      // Re-run the debounced-save effect: edits made while the initial load was
      // in flight were skipped because hydration had not finished yet.
      if (mountedRef.current) setHydrationTick((n) => n + 1)
    }
  }, [status, user?.id, hadStoredData, notify, reportSyncError, importLocalData])

  useEffect(() => {
    if (status === 'authenticated') {
      void hydrate()
    } else {
      hydratedRef.current = false
      hydratingRef.current = false
      lastSyncedRef.current = null
      retryDelayRef.current = RETRY_DELAY_MS
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
      setSyncStatus('offline')
      setSyncError('')
    }
  }, [status, hydrate])

  // Debounced save after every local change.
  useEffect(() => {
    if (!isCloud || !hydratedRef.current) return
    if (lastSyncedRef.current && cloudDataEqual(lastSyncedRef.current, data)) return
    const timer = window.setTimeout(() => void runSyncRef.current(), SYNC_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [data, isCloud, hydrationTick])

  // Retry as soon as the browser is back online.
  useEffect(() => {
    const onOnline = () => {
      if (status === 'authenticated' && hydratedRef.current) void runSyncRef.current()
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [status])

  /**
   * Pulls the cloud copy. Pending local edits are uploaded first; if that write
   * fails the refresh is cancelled so unsaved work is never replaced by older
   * cloud data. `silent` is used for background realtime refreshes.
   */
  const pullRemote = useCallback(
    async (silent: boolean) => {
      if (status !== 'authenticated' || !hydratedRef.current) return
      try {
        const uploaded = await runSyncRef.current()
        if (!uploaded && lastSyncedRef.current && !cloudDataEqual(lastSyncedRef.current, dataRef.current)) {
          if (!silent) notify('Could not upload your pending changes, so the refresh was cancelled to protect them.', 'error')
          return
        }

        const before = dataRef.current
        const snapshot = await cloud.load(before.settings)
        if (dataRef.current !== before) {
          // A newer edit arrived while loading; let the debounced save handle it
          // instead of overwriting it with this snapshot.
          if (!silent) notify('A newer local change is still saving; refresh skipped.', 'info')
          return
        }

        const remote = snapshot.data
        const merged: AppData = {
          ...remote,
          settings: { ...remote.settings, aiApiKey: before.settings.aiApiKey, aiKeyStorage: before.settings.aiKeyStorage },
        }
        const reconciled = reconcileDebtStatuses(merged)
        lastSyncedRef.current = merged
        dataRef.current = reconciled
        if (user?.id) saveLastSynced(user.id, merged)
        hydratedRef.current = true
        setData(reconciled)
        setSyncStatus(cloudDataEqual(merged, reconciled) ? 'saved' : 'saving')
        setSyncError('')
        lastErrorRef.current = ''
        if (!silent) notify('Refreshed from the cloud.', 'info')
      } catch (err) {
        reportSyncError(err, 'Could not refresh from the cloud.')
      }
    },
    [status, notify, reportSyncError, user?.id],
  )

  const refreshFromCloud = useCallback(async () => {
    await pullRemote(false)
  }, [pullRemote])

  // Realtime: another device changed a finance table. Only adopt it when this
  // device has no pending edits, and ignore the echo of our own writes.
  useEffect(() => {
    if (status !== 'authenticated') return
    let timer: number | null = null
    const schedule = () => {
      if (!hydratedRef.current) return
      if (Date.now() - lastPushAtRef.current < 2000) return
      if (lastSyncedRef.current && !cloudDataEqual(lastSyncedRef.current, dataRef.current)) return
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        void pullRemote(true)
      }, 600)
    }
    const channel = supabase
      .channel('bilalfinance-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_transactions' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_debts' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_goals' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_months' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_settings' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_reports' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bf_categories' }, schedule)
      .subscribe()
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [status, pullRemote])

  const migrateLocalToCloud = useCallback(async () => {
    if (status !== 'authenticated') throw new Error('Sign in first.')
    setSyncStatus('saving')
    try {
      const local = dataRef.current
      await cloud.pushAll(local)
      lastSyncedRef.current = local
      if (user?.id) saveLastSynced(user.id, local)
      setSyncStatus('saved')
      setSyncError('')
      notify('This device’s data is now saved in your cloud account.', 'success')
    } catch (err) {
      reportSyncError(err, 'Could not upload this device’s data.')
      throw err
    }
  }, [status, notify, reportSyncError, user?.id])

  const mergeLocalBackup = useCallback(async () => {
    const backup = loadPreCloudBackup()
    if (!backup) throw new Error('No saved local backup exists on this device.')
    if (!hasRealUserData(backup)) throw new Error('The saved local backup contains no personal records.')
    if (status !== 'authenticated') throw new Error('Sign in first.')
    setSyncStatus('saving')
    try {
      await cloud.pushAll(backup)
      lastSyncedRef.current = null
      await pullRemote(true)
      setHasLocalBackup(true)
      notify('The saved local backup was merged into your cloud account.', 'success')
    } catch (err) {
      reportSyncError(err, 'Could not merge the local backup.')
      throw err
    }
  }, [status, notify, pullRemote, reportSyncError])

  const applyLocal = useCallback((target: AppData) => {
    dataRef.current = target
    setData(target)
  }, [])

  /**
   * Writes one exact data snapshot. The UI updates immediately (local-first),
   * but callers only show a success message after this promise resolves true.
   * A rejected write restores the last confirmed cloud state, so a failed
   * INSERT can never look like a saved record.
   */
  const writeTarget = useCallback(
    (target: AppData): Promise<boolean> => {
      if (!isCloud) {
        applyLocal(target)
        return Promise.resolve(true)
      }
      if (lastSyncedRef.current && cloudDataEqual(lastSyncedRef.current, target)) {
        if (pendingTargetRef.current === target) pendingTargetRef.current = null
        return Promise.resolve(true)
      }

      const run = syncChainRef.current.then(async () => {
        if (!mountedRef.current) return false
        setSyncStatus('saving')
        try {
          await cloud.saveChanges(lastSyncedRef.current, target)
          lastSyncedRef.current = target
          if (user?.id) saveLastSynced(user.id, target)
          lastPushAtRef.current = Date.now()
          retryDelayRef.current = RETRY_DELAY_MS
          lastErrorRef.current = ''
          failedTargetRef.current = null
          setSyncError('')
          setSyncStatus('saved')
          // A newer keystroke may already have moved the UI forward; never
          // replace it with this older confirmed snapshot.
          if (pendingTargetRef.current === target) {
            pendingTargetRef.current = null
            applyLocal(target)
          }
          return true
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Could not save changes to Supabase.'
          lastErrorRef.current = message
          setSyncError(message)
          setSyncStatus('error')
          notify(`Could not save changes. ${message}`, 'error')
          if (pendingTargetRef.current === target) {
            pendingTargetRef.current = null
            failedTargetRef.current = target
            if (lastSyncedRef.current) applyLocal(lastSyncedRef.current)
          }
          return false
        }
      })
      syncChainRef.current = run.catch(() => false)
      return run
    },
    [applyLocal, isCloud, user?.id, notify],
  )

  const mutate = useCallback(
    (updater: (current: AppData) => AppData): Promise<boolean> => {
      if (isCloud && !hydratedRef.current) {
        const message = 'Could not save: your cloud data is still loading. Try again.'
        setSyncError(message)
        setSyncStatus('error')
        notify(message, 'error')
        return Promise.resolve(false)
      }
      const base = pendingTargetRef.current ?? dataRef.current
      // Debt completion is derived from the ledger and must be recalculated in
      // the same snapshot as every transaction / debt change, so the status
      // and completion date are included in the confirmed Supabase write.
      const next = reconcileDebtStatuses(updater(base))
      pendingTargetRef.current = next
      failedTargetRef.current = null
      // Show the change immediately. Forms still decide when to close or show
      // success based on the returned promise, which only resolves after the
      // database write is confirmed.
      applyLocal(next)
      return writeTarget(next)
    },
    [applyLocal, isCloud, notify, writeTarget],
  )

  const retryFailed = useCallback(() => {
    const target = failedTargetRef.current
    if (!target) return false
    failedTargetRef.current = null
    pendingTargetRef.current = target
    setSyncStatus('saving')
    void writeTarget(target)
    return true
  }, [writeTarget])

  const retrySync = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
    retryDelayRef.current = RETRY_DELAY_MS
    if (!hydratedRef.current) {
      // The initial cloud load failed; a plain save cannot recover from that.
      void hydrate()
      return
    }
    if (retryFailed()) return
    setSyncStatus('saving')
    void runSyncRef.current()
  }, [hydrate, retryFailed])

  const value = useMemo<FinanceContextValue>(
    () => ({
      data,
      selectedMonth,
      setSelectedMonth,
      addTransaction: (tx) =>
        mutate((current) => ({
          ...current,
          transactions: [...current.transactions, { ...tx, id: uid('tx'), createdAt: new Date().toISOString() }],
        })),
      updateTransaction: (id, patch) =>
        mutate((current) => ({
          ...current,
          transactions: current.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),
      deleteTransaction: (id) =>
        mutate((current) => ({ ...current, transactions: current.transactions.filter((t) => t.id !== id) })),
      addDebt: (debt) =>
        mutate((current) => ({
          ...current,
          debts: [...current.debts, { ...debt, id: uid('debt'), createdAt: new Date().toISOString() }],
        })),
      updateDebt: (id, patch) =>
        mutate((current) => ({ ...current, debts: current.debts.map((d) => (d.id === id ? { ...d, ...patch } : d)) })),
      deleteDebt: (id) =>
        mutate((current) => ({
          ...current,
          debts: current.debts.filter((d) => d.id !== id),
          transactions: current.transactions.map((t) => (t.debtId === id ? { ...t, debtId: undefined } : t)),
        })),
      addGoal: (goal) =>
        mutate((current) => ({
          ...current,
          goals: [...current.goals, { ...goal, id: uid('goal'), createdAt: new Date().toISOString() }],
        })),
      updateGoal: (id, patch) =>
        mutate((current) => ({ ...current, goals: current.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) })),
      deleteGoal: (id) =>
        mutate((current) => ({
          ...current,
          goals: current.goals.filter((g) => g.id !== id),
          transactions: current.transactions.map((t) => (t.goalId === id ? { ...t, goalId: undefined } : t)),
        })),
      updateMonth: (month, patch) =>
        mutate((current) => {
          const existing = current.months.find((m) => m.key === month) ?? emptyMonthRecord(month, current)
          return {
            ...current,
            months: current.months.some((m) => m.key === month)
              ? current.months.map((m) => (m.key === month ? { ...m, ...patch } : m))
              : [...current.months, { ...existing, ...patch }],
          }
        }),
      updateSettings: (patch) => mutate((current) => ({ ...current, settings: { ...current.settings, ...patch } })),
      renameCategory: (from, to) =>
        mutate((current) => ({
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
        mutate((current) => ({
          ...current,
          reports: {
            ...current.reports,
            [month]: { month, content, model, generatedAt: new Date().toISOString() },
          },
        })),
      clearReport: (month) =>
        mutate((current) => {
          const reports = { ...current.reports }
          delete reports[month]
          return { ...current, reports }
        }),
      importData: (incoming) =>
        mutate(() => incoming).then((ok) => {
          if (ok) setMonth(incoming.months.map((m) => m.key).sort().at(-1) ?? defaultMonthKey())
          return ok
        }),
      resetData: () =>
        mutate((current) => ({
          ...current,
          transactions: [],
          debts: [],
          goals: [],
          reports: {},
          months: [emptyMonthRecord('2026-12', current)],
        })).then((ok) => {
          if (ok) {
            setMonth('2026-12')
            saveSessionKey('')
          }
          return ok
        }),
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
          // Move the existing key atomically so it is never lost during the switch.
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
      syncError,
      retrySync,
      migrateLocalToCloud,
      refreshFromCloud,
      hasLocalBackup,
      mergeLocalBackup,
    }),
    [
      data,
      selectedMonth,
      setSelectedMonth,
      mutate,
      toasts,
      notify,
      dismissToast,
      syncStatus,
      syncError,
      retrySync,
      migrateLocalToCloud,
      refreshFromCloud,
      hasLocalBackup,
      mergeLocalBackup,
    ],
  )

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext)
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider')
  return ctx
}
