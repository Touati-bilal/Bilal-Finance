import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import { useAuth } from '../context/AuthContext'
import { Cloud, CloudUpload, LogOut, RefreshCw } from 'lucide-react'
import type { AppData, BudgetItem } from '../types'
import { isValidBackup, getMonthStats } from '../lib/finance'
import { normalizeData } from '../lib/storage'
import {
  AI_PROVIDER,
  AIConfigError,
  GROQ_MODEL,
  GROQ_MODEL_LABEL,
  clearGroqKey,
  getAIConfigStatus,
  saveGroqKey,
  testGroqConnection,
  type AIConfigSource,
} from '../lib/ai'
import { mad, num, toNumber, uid } from '../lib/format'
import { Card, CardHeader, ConfirmDialog, Field, Modal, PageHeader } from '../components/Primitives'

export function SettingsPage() {
  const {
    data,
    updateSettings,
    renameCategory,
    importData,
    resetData,
    notify,
    syncStatus,
    syncError,
    retrySync,
    migrateLocalToCloud,
    refreshFromCloud,
    hasLocalBackup,
    mergeLocalBackup,
  } = useFinance()
  const { user, signOut, status } = useAuth()
  const [migrating, setMigrating] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [aiStatus, setAiStatus] = useState<
    'checking' | 'ready' | 'missing' | 'unverified' | 'testing' | 'invalid' | 'failed' | 'unknown'
  >('checking')
  const [aiError, setAiError] = useState('')
  const [aiSource, setAiSource] = useState<AIConfigSource>(null)
  const [aiVerified, setAiVerified] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [aiBusy, setAiBusy] = useState<'save' | 'test' | 'clear' | null>(null)
  const [newCategory, setNewCategory] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deletingCategory, setDeletingCategory] = useState<string | null>(null)
  const [pendingImport, setPendingImport] = useState<AppData | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [budgetForm, setBudgetForm] = useState(false)
  const [budgetEdit, setBudgetEdit] = useState<BudgetItem | null>(null)
  const [budgetName, setBudgetName] = useState('')
  const [budgetPlanned, setBudgetPlanned] = useState('')
  const [budgetCategory, setBudgetCategory] = useState('Subscriptions')
  const [savingPreference, setSavingPreference] = useState(false)

  useEffect(() => {
    let active = true
    getAIConfigStatus()
      .then((status) => {
        if (!active) return
        setAiSource(status.source)
        setAiVerified(false)
        setAiStatus(status.configured ? (status.source === 'session' ? 'unverified' : 'ready') : 'missing')
        setAiError('')
      })
      .catch((err: unknown) => {
        if (!active) return
        setAiStatus('unknown')
        setAiError(err instanceof Error ? err.message : 'Could not read the AI configuration.')
      })
    return () => {
      active = false
    }
  }, [])

  function exportAll() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bilal-finance-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    notify('Full backup downloaded')
  }

  async function readImport(file: File | undefined) {
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!isValidBackup(parsed)) return notify('This file is not a valid Bilal Finance backup', 'error')
      setPendingImport(normalizeData(parsed))
    } catch {
      notify('Could not read that JSON file', 'error')
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  function categoryUsage(name: string) {
    return {
      transactions: data.transactions.filter((t) => t.category === name).length,
      budgets: data.settings.defaultBudgetItems.filter((i) => i.category === name).length +
        data.months.reduce((s, m) => s + m.budgetItems.filter((i) => i.category === name).length, 0),
    }
  }

  function openBudgetForm(item?: BudgetItem) {
    setBudgetEdit(item ?? null)
    setBudgetName(item?.name ?? '')
    setBudgetPlanned(item ? String(item.planned) : '')
    setBudgetCategory(item?.category ?? data.settings.categories[0] ?? 'Other')
    setBudgetForm(true)
  }

  async function saveDefaultBudget() {
    if (savingPreference) return
    const value = toNumber(budgetPlanned)
    if (!budgetName.trim() || value < 0) return notify('Enter a name and valid amount', 'error')
    const items = budgetEdit
      ? data.settings.defaultBudgetItems.map((i) => (i.id === budgetEdit.id ? { ...i, name: budgetName.trim(), planned: value, category: budgetCategory } : i))
      : [...data.settings.defaultBudgetItems, { id: uid('budget'), name: budgetName.trim(), planned: value, category: budgetCategory }]
    setSavingPreference(true)
    try {
      const ok = await updateSettings({ defaultBudgetItems: items })
      if (!ok) return
      notify('Default budget updated')
      setBudgetForm(false)
    } finally {
      setSavingPreference(false)
    }
  }

  async function saveAIKey() {
    if (aiBusy) return
    const value = apiKey.trim()
    if (!value) {
      setAiStatus('invalid')
      setAiError('Enter your Groq API key first.')
      return
    }
    setAiBusy('save')
    setAiError('')
    try {
      const status = await saveGroqKey(value)
      setAiSource(status.source)
      setAiVerified(false)
      setAiStatus('unverified')
      setApiKey('')
      setShowApiKey(false)
      notify('Groq key saved for this browser session')
    } catch (err) {
      const error = err instanceof AIConfigError ? err : null
      setAiStatus(error?.code === 'invalid_format' ? 'invalid' : 'failed')
      setAiError(err instanceof Error ? err.message : 'Could not save the Groq API key.')
    } finally {
      setAiBusy(null)
    }
  }

  async function testAIKey() {
    if (aiBusy) return
    setAiBusy('test')
    setAiStatus('testing')
    setAiError('')
    try {
      const result = await testGroqConnection()
      setAiSource(result.source)
      setAiVerified(true)
      setAiStatus('ready')
      notify('Groq connection verified')
    } catch (err) {
      const error = err instanceof AIConfigError ? err : null
      setAiVerified(false)
      if (error?.code === 'not_configured') {
        setAiSource(null)
        setAiStatus('missing')
      } else if (error?.code === 'invalid_key') {
        setAiStatus('invalid')
      } else {
        setAiStatus('failed')
      }
      setAiError(err instanceof Error ? err.message : 'Could not test the Groq connection.')
    } finally {
      setAiBusy(null)
    }
  }

  async function clearAIKey() {
    if (aiBusy) return
    setAiBusy('clear')
    setAiError('')
    try {
      const status = await clearGroqKey()
      setAiSource(status.source)
      setAiVerified(false)
      setAiStatus(status.configured ? (status.source === 'server' ? 'ready' : 'unverified') : 'missing')
      setApiKey('')
      setShowApiKey(false)
      notify(status.configured ? 'Session key cleared — server fallback is still active' : 'Groq API key cleared')
    } catch (err) {
      setAiStatus('failed')
      setAiError(err instanceof Error ? err.message : 'Could not clear the Groq API key.')
    } finally {
      setAiBusy(null)
    }
  }

  async function renameSelectedCategory() {
    if (savingPreference) return
    const to = renameValue.trim()
    if (!to || !renaming) return
    if (data.settings.categories.includes(to) && to !== renaming) return notify('That category already exists', 'error')
    setSavingPreference(true)
    try {
      const ok = await renameCategory(renaming, to)
      if (!ok) return
      setRenaming(null)
      notify('Category renamed everywhere')
    } finally {
      setSavingPreference(false)
    }
  }

  const aiStatusLabel =
    aiStatus === 'checking'
      ? 'Checking…'
      : aiStatus === 'testing'
        ? 'Testing connection…'
        : aiStatus === 'missing'
          ? 'Not configured'
          : aiStatus === 'unverified'
            ? 'Saved — test connection'
            : aiStatus === 'invalid'
              ? 'Invalid API key'
              : aiStatus === 'failed'
                ? 'Connection failed'
                : aiStatus === 'unknown'
                  ? 'Unavailable'
                  : aiVerified
                    ? 'Connected'
                    : 'Configured'

  const aiStatusTone =
    aiStatus === 'ready'
      ? 'text-emerald-400'
      : aiStatus === 'invalid' || aiStatus === 'failed'
        ? 'text-red-400'
        : aiStatus === 'missing'
          ? 'text-amber-300'
          : aiStatus === 'unverified'
            ? 'text-sky-300'
            : 'text-slate-300'

  const aiSourceText =
    aiSource === 'session'
      ? 'Session cookie active in this browser.'
      : aiSource === 'server'
        ? 'Using the deployment-wide GROQ_API_KEY fallback.'
        : 'No key is active.'

  return (
    <>
      <PageHeader
        eyebrow="Preferences & data"
        title="Settings"
        description="Your data syncs securely across all your devices. Export a backup regularly for extra safety."
      />

      <Card className="mb-4">
        <CardHeader
          title="Cloud sync"
          subtitle={status === 'authenticated' ? `Signed in as ${user?.email ?? ''}` : 'Sign in to sync across devices'}
          icon={<Cloud size={16} />}
          action={
            status === 'authenticated' ? (
              <button className="btn-secondary" onClick={() => signOut()}><LogOut size={14} /> Sign out</button>
            ) : undefined
          }
        />
        <div className="space-y-3 px-5 py-5">
          <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
            <span className="text-sm text-slate-400">Status</span>
            <span className={`text-sm font-medium ${syncStatus === 'error' ? 'text-red-400' : syncStatus === 'saved' ? 'text-emerald-400' : syncStatus === 'saving' || syncStatus === 'loading' ? 'text-amber-300' : 'text-slate-300'}`}>
              {syncStatus === 'saved'
                ? '✓ Saved to cloud'
                : syncStatus === 'saving'
                  ? 'Saving…'
                  : syncStatus === 'loading'
                    ? 'Loading…'
                    : syncStatus === 'error'
                      ? 'Could not save'
                      : 'Local only'}
            </span>
          </div>
          {syncStatus === 'error' && (
            <div className="rounded-xl border border-red-500/25 bg-red-500/[0.06] px-3 py-2.5">
              <p className="text-xs leading-relaxed text-red-300">{syncError || 'Changes could not be saved to the cloud.'}</p>
              <p className="mt-1 text-[11px] text-slate-500">Your changes are still kept on this device and will retry automatically.</p>
              <button className="btn-secondary mt-2" onClick={() => retrySync()}><RefreshCw size={14} /> Retry now</button>
            </div>
          )}
          {status === 'authenticated' && (
            <div className="flex flex-wrap gap-2">
              <button className="btn-secondary" onClick={() => refreshFromCloud()}><RefreshCw size={14} /> Refresh from cloud</button>
              <button className="btn-secondary" disabled={migrating} onClick={async () => {
                setMigrating(true)
                try { await migrateLocalToCloud() } finally { setMigrating(false) }
              }}><CloudUpload size={14} /> {migrating ? 'Importing…' : 'Import local data to cloud'}</button>
              {hasLocalBackup && (
                <button className="btn-secondary" disabled={migrating} onClick={async () => {
                  setMigrating(true)
                  try { await mergeLocalBackup() } finally { setMigrating(false) }
                }}><DatabaseBackup size={14} /> Merge saved local backup</button>
              )}
            </div>
          )}
          <p className="text-xs leading-relaxed text-slate-500">
            Financial records are stored in Supabase and protected by Row Level Security. The Groq API key is kept only in a session cookie for this browser or in the server environment — never in Supabase.
          </p>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="General" subtitle="Used as defaults for new months" icon={<Settings2 size={16} />} />
          <div className="space-y-4 px-5 py-5">
            <Field label="Monthly salary (MAD)" hint="Each month has its own editable income value.">
              <input className="input" type="number" min="0" step="1" value={data.settings.monthlySalary} onChange={(e) => updateSettings({ monthlySalary: toNumber(e.target.value) })} />
            </Field>
            <Field label="Currency">
              <input className="input cursor-not-allowed opacity-60" value="MAD — Moroccan Dirham" readOnly />
            </Field>
            <Field label="Default monthly savings goal (MAD)">
              <input className="input" type="number" min="0" step="1" value={data.settings.defaultSavingsGoal} onChange={(e) => updateSettings({ defaultSavingsGoal: toNumber(e.target.value) })} />
            </Field>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-xs text-slate-400">
              December 2026 baseline: salary {mad(2200)}, planned expenses {mad(768)}, savings target {mad(1000)}, expected personal money {mad(432)}.
            </div>
          </div>
        </Card>

        <Card className="min-w-0">
          <CardHeader title="AI configuration" subtitle="Groq provider · manage your own key" icon={<KeyRound size={16} />} />
          <div className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">Provider</span>
                <span className="chip border-emerald-500/25 bg-emerald-500/10 text-emerald-300">{AI_PROVIDER}</span>
              </div>
              <div className="mt-3 border-t border-white/[0.06] pt-3">
                <span className="text-xs text-slate-400">Model</span>
                <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-200">{GROQ_MODEL}</p>
                <p className="mt-1 text-[11px] text-slate-500">{GROQ_MODEL_LABEL} · fixed model, no automatic fallback</p>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-xs text-slate-400">
                  {aiStatus === 'checking' || aiStatus === 'testing' ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : aiStatus === 'ready' ? (
                    <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
                  ) : aiStatus === 'unverified' ? (
                    <KeyRound size={15} className="shrink-0 text-sky-300" />
                  ) : (
                    <AlertTriangle
                      size={15}
                      className={
                        aiStatus === 'missing'
                          ? 'shrink-0 text-amber-400'
                          : aiStatus === 'invalid' || aiStatus === 'failed'
                            ? 'shrink-0 text-red-400'
                            : 'shrink-0 text-slate-400'
                      }
                    />
                  )}
                  <span className="break-words">API key</span>
                </span>
                <span className={`shrink-0 text-xs font-medium ${aiStatusTone}`}>{aiStatusLabel}</span>
              </div>
              <p className="mt-2 break-words text-[11px] leading-relaxed text-slate-500">{aiSourceText}</p>
              {aiError ? (
                <p className="mt-2 break-words text-[11px] leading-relaxed text-red-300">{aiError}</p>
              ) : aiStatus === 'missing' ? (
                <p className="mt-2 break-words text-[11px] leading-relaxed text-amber-200/80">
                  Paste your Groq key below and save it for this browser session.
                </p>
              ) : aiStatus === 'unverified' ? (
                <p className="mt-2 break-words text-[11px] leading-relaxed text-sky-200/80">
                  Saved. Run Test connection to verify the key with Groq.
                </p>
              ) : aiStatus === 'ready' ? (
                <p className="mt-2 break-words text-[11px] leading-relaxed text-emerald-200/80">
                  {aiVerified
                    ? 'Groq accepted the key and the fixed model is available.'
                    : 'A key is available. Run Test connection to verify it.'}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="groq-api-key" className="label">Enter your Groq API key</label>
              <div className="relative">
                <input
                  id="groq-api-key"
                  className="input pr-12"
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="gsk_..."
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
                  onClick={() => setShowApiKey((value) => !value)}
                  aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                  title={showApiKey ? 'Hide API key' : 'Show API key'}
                >
                  {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="hint">The key is sent over HTTPS to this app's server route. Save it, then test the connection.</p>

              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <button className="btn-primary" onClick={saveAIKey} disabled={!!aiBusy || !apiKey.trim()}>
                  {aiBusy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  {aiBusy === 'save' ? 'Saving…' : 'Save API key'}
                </button>
                <button className="btn-secondary" onClick={testAIKey} disabled={!!aiBusy || !aiSource}>
                  {aiBusy === 'test' ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
                  {aiBusy === 'test' ? 'Testing…' : 'Test connection'}
                </button>
                <button className="btn-danger border border-red-500/20" onClick={clearAIKey} disabled={!!aiBusy || aiSource !== 'session'}>
                  <Trash2 size={15} /> Clear API key
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3 text-xs leading-relaxed text-emerald-200/80">
              <ShieldCheck size={14} className="mb-1.5 inline" />{' '}
              <strong className="font-semibold text-emerald-200">Session-only storage.</strong> The key is kept in a Secure,
              HttpOnly session cookie for this browser. It is never written to Supabase, localStorage, URLs or logs, and the
              server keeps no copy. It normally clears when the browser session ends.
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3 text-xs leading-relaxed text-amber-200/80">
              <AlertTriangle size={14} className="mb-1.5 inline" />{' '}
              <strong className="font-semibold text-amber-200">Cross-device limit.</strong> This project has no encrypted
              server-side secret store, so the key does not sync between your phone and PC. Enter it once per browser session
              on each device. A deployment-wide <code className="rounded bg-white/5 px-1">GROQ_API_KEY</code> still works as a
              fallback.
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500">
              Create a key at{' '}
              <a
                className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300"
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noreferrer"
              >
                console.groq.com/keys <ExternalLink size={12} />
              </a>
              . The model is fixed to <code className="break-all rounded bg-white/5 px-1">{GROQ_MODEL}</code>.
            </p>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Default monthly budget" subtitle="Applied to new months; edit any month on the Budget page" icon={<DatabaseBackup size={16} />} action={<button className="btn-secondary" onClick={() => openBudgetForm()}><Plus size={14} /> Add</button>} />
          <div className="px-5 py-4">
            <div className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.07]">
              {data.settings.defaultBudgetItems.map((item) => (
                <div key={item.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-200">{item.name}</p>
                    <p className="text-[11px] text-slate-500">{item.category}</p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-sky-300">{num(item.planned)} MAD</span>
                  <button className="icon-btn h-8 w-8" onClick={() => openBudgetForm(item)} aria-label={`Edit ${item.name}`}><Pencil size={14} /></button>
                  <button className="icon-btn h-8 w-8 hover:bg-red-500/10 hover:text-red-400" onClick={() => updateSettings({ defaultBudgetItems: data.settings.defaultBudgetItems.filter((i) => i.id !== item.id) })} aria-label={`Delete ${item.name}`}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <p className="hint">Total planned: {mad(data.settings.defaultBudgetItems.reduce((s, i) => s + i.planned, 0))}</p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Expense categories" subtitle="Add, rename or remove categories" icon={<Settings2 size={16} />} />
          <div className="px-5 py-4">
            <div className="flex gap-2">
              <input className="input min-w-0" placeholder="New category name" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
              <button className="btn-primary shrink-0" onClick={async () => {
                const name = newCategory.trim()
                if (!name) return
                if (data.settings.categories.includes(name)) return notify('That category already exists', 'error')
                const ok = await updateSettings({ categories: [...data.settings.categories, name] })
                if (!ok) return
                setNewCategory('')
                notify('Category added')
              }}><Plus size={15} /> Add</button>
            </div>
            <div className="mt-4 flex max-h-[280px] flex-wrap gap-2 overflow-y-auto">
              {data.settings.categories.map((category) => {
                const usage = categoryUsage(category)
                return (
                  <div key={category} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] py-1 pl-3 pr-1 text-xs text-slate-300">
                    <span className="min-w-0 break-words">{category}</span>
                    {(usage.transactions > 0 || usage.budgets > 0) && <span className="text-[10px] text-slate-600">{usage.transactions + usage.budgets}</span>}
                    <button className="icon-btn h-6 w-6" onClick={() => { setRenaming(category); setRenameValue(category) }} aria-label={`Rename ${category}`}><Pencil size={12} /></button>
                    <button className="icon-btn h-6 w-6 hover:bg-red-500/10 hover:text-red-400" onClick={() => setDeletingCategory(category)} aria-label={`Delete ${category}`}><Trash2 size={12} /></button>
                  </div>
                )
              })}
            </div>
            <p className="hint">Renaming updates existing transactions and budgets automatically.</p>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Backup & recovery" subtitle="Your data never leaves this device unless you export it" icon={<FileJson size={16} />} />
          <div className="space-y-4 px-5 py-5">
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { label: 'Transactions', value: data.transactions.length },
                { label: 'Months', value: data.months.length },
                { label: 'Debts / goals', value: data.debts.length + data.goals.length },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-lg font-bold text-slate-100">{num(s.value)}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">{s.label}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={exportAll}><Download size={15} /> Export all data (JSON)</button>
              <button className="btn-secondary" onClick={() => fileRef.current?.click()}><Upload size={15} /> Import backup</button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => readImport(e.target.files?.[0])} />
            </div>
            <p className="hint">Importing replaces all current data. Export a backup first if you are unsure.</p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Danger zone" subtitle="Irreversible actions" icon={<AlertTriangle size={16} />} />
          <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-red-300">Reset all financial data</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">Deletes every transaction, debt, goal, note and report. Browser data cannot be recovered without a backup.</p>
            </div>
            <button className="btn-danger shrink-0 border border-red-500/30" onClick={() => setConfirmReset(true)}><RotateCcw size={15} /> Reset</button>
          </div>
          <div className="border-t border-white/[0.06] px-5 py-4 text-xs leading-relaxed text-slate-500">
            <ShieldCheck size={14} className="mb-1.5 inline text-emerald-400" /> Private by design: your records are protected by Supabase Row Level Security. Only your account can read or write your financial data.
            {' '}Current month remaining: <span className="font-semibold text-emerald-400">{mad(getMonthStats(data, data.months[0]?.key ?? '2026-12').remaining)}</span>.
          </div>
        </Card>
      </div>

      <Modal open={budgetForm} onClose={() => setBudgetForm(false)} title={budgetEdit ? 'Edit default budget item' : 'New default budget item'}>
        <div className="space-y-4">
          <Field label="Name"><input className="input" value={budgetName} onChange={(e) => setBudgetName(e.target.value)} /></Field>
          <Field label="Planned amount (MAD)"><input className="input" type="number" min="0" value={budgetPlanned} onChange={(e) => setBudgetPlanned(e.target.value)} /></Field>
          <Field label="Expense category">
            <select className="input" value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value)}>
              {data.settings.categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setBudgetForm(false)} disabled={savingPreference}>Cancel</button>
          <button className="btn-primary" onClick={saveDefaultBudget} disabled={savingPreference}>{savingPreference ? 'Saving…' : 'Save'}</button>
        </div>
      </Modal>

      <Modal open={!!renaming} onClose={() => setRenaming(null)} title="Rename category">
        <Field label="New name"><input className="input" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} /></Field>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setRenaming(null)} disabled={savingPreference}>Cancel</button>
          <button className="btn-primary" onClick={renameSelectedCategory} disabled={savingPreference}>{savingPreference ? 'Saving…' : 'Rename'}</button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deletingCategory}
        onClose={() => setDeletingCategory(null)}
        onConfirm={async () => {
          if (!deletingCategory) return false
          const usage = categoryUsage(deletingCategory)
          if (usage.transactions > 0 || usage.budgets > 0) {
            notify('Category is in use — rename it instead', 'error')
            return false
          }
          const ok = await updateSettings({ categories: data.settings.categories.filter((c) => c !== deletingCategory) })
          if (ok) notify('Category removed', 'info')
          return ok
        }}
        title="Delete category?"
        message={`“${deletingCategory ?? ''}” will be removed. Categories used by transactions or budgets cannot be deleted — rename them instead.`}
      />
      <ConfirmDialog
        open={!!pendingImport}
        onClose={() => setPendingImport(null)}
        onConfirm={async () => {
          if (!pendingImport) return false
          const ok = await importData(pendingImport)
          if (ok) notify('Backup restored')
          return ok
        }}
        title="Replace all data with this backup?"
        message={`The backup contains ${pendingImport?.transactions.length ?? 0} transactions, ${pendingImport?.debts.length ?? 0} debts and ${pendingImport?.months.length ?? 0} months. Everything currently in this browser will be replaced.`}
        confirmLabel="Restore backup"
      />
      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={async () => {
          const ok = await resetData()
          if (ok) notify('Financial data reset', 'info')
          return ok
        }}
        title="Reset all financial data?"
        message="This permanently deletes every transaction, debt, savings goal, monthly note and AI report. This cannot be undone unless you have a JSON backup."
        confirmLabel="Delete everything"
        requireText="RESET"
      />
    </>
  )
}
