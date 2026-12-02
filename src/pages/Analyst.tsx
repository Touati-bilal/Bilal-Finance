import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Bot, CheckCircle2, KeyRound, Loader2, LockKeyhole, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import { AI_SECTIONS, GEMINI_MODELS, buildPrompt, callGemini } from '../lib/ai'
import { repairGeminiModel } from '../lib/gemini'
import { getMonthStats, monthTransactions, totalDebtRemaining, totalAccumulatedSavings } from '../lib/finance'
import { monthLabel } from '../lib/date'
import { mad } from '../lib/format'
import { Badge, Card, CardHeader, ConfirmDialog, PageHeader } from '../components/Primitives'

export function Analyst() {
  const { data, selectedMonth, getApiKey, updateSettings, saveReport, clearReport, notify } = useFinance()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const report = data.reports[selectedMonth]
  const hasKey = !!getApiKey()
  const stats = getMonthStats(data, selectedMonth)
  const txCount = monthTransactions(data, selectedMonth).length
  const modelKnown = GEMINI_MODELS.some((m) => m.id === data.settings.geminiModel)

  async function analyze() {
    const key = getApiKey()
    if (!key) {
      setError('No API key found. Add your Gemini key in Settings → AI first.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const model = repairGeminiModel(data.settings.geminiModel)
      const prompt = buildPrompt(data, selectedMonth)
      const text = await callGemini(key, model, prompt)
      const saved = await saveReport(selectedMonth, text, model)
      if (!saved) {
        setError('Gemini returned an analysis, but it could not be saved to your account. The full error is shown in the sync banner.')
        return
      }
      notify('Gemini analysis ready')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while contacting Gemini.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="On-demand financial analysis"
        title="Gemini Financial Analyst"
        description={`A personal monthly report written from your actual records for ${monthLabel(selectedMonth)}. Nothing is sent until you press Analyze.`}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Analysis setup" subtitle="Runs only when you click" icon={<Bot size={16} />} />
            <div className="space-y-4 px-5 py-5">
              <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center gap-2 text-sm text-slate-300">
                  <KeyRound size={16} className={hasKey ? 'text-emerald-400' : 'text-amber-400'} />
                  API key
                </div>
                {hasKey ? <Badge tone="positive">Configured</Badge> : <Badge tone="warning">Missing</Badge>}
              </div>
              {!hasKey && (
                <Link to="/settings" className="btn-secondary w-full"><KeyRound size={15} /> Add key in Settings</Link>
              )}
              <div>
                <label className="label">Gemini model</label>
                <select
                  className="input"
                  value={modelKnown ? data.settings.geminiModel : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') updateSettings({ geminiModel: e.target.value })
                  }}
                >
                  {GEMINI_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  <option value="custom">Custom model ID…</option>
                </select>
                {!modelKnown && (
                  <input
                    className="input mt-2"
                    placeholder="e.g. gemini-2.5-flash"
                    value={data.settings.geminiModel}
                    onChange={(e) => updateSettings({ geminiModel: e.target.value })}
                  />
                )}
                <p className="hint">Only Google Gemini model IDs are accepted. The pre-listed models are currently supported; you can also enter another Gemini ID available to your key.</p>
              </div>
              <button className="btn-primary w-full" onClick={analyze} disabled={loading || !hasKey}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {loading ? 'Analyzing…' : report ? 'Regenerate report' : 'Analyze this month'}
              </button>
              {error && (
                <div className="rounded-xl border border-red-500/25 bg-red-500/[0.07] p-3 text-xs leading-relaxed text-red-300">
                  <AlertTriangle size={14} className="mb-1.5" /> {error}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="What will be sent" subtitle="Only on Analyze" icon={<ShieldCheck size={16} />} />
            <div className="space-y-2.5 px-5 py-4 text-xs text-slate-400">
              <div className="flex justify-between"><span>Transactions for the month</span><span className="font-semibold text-slate-200">{txCount}</span></div>
              <div className="flex justify-between"><span>Income / expenses / savings</span><span className="font-semibold text-slate-200">{mad(stats.income)} / {mad(stats.expenses)} / {mad(stats.savings)}</span></div>
              <div className="flex justify-between"><span>Debt & savings totals</span><span className="font-semibold text-slate-200">{mad(totalDebtRemaining(data))} / {mad(totalAccumulatedSavings(data))}</span></div>
              <div className="flex justify-between"><span>Your monthly notes</span><span className="font-semibold text-slate-200">Included if written</span></div>
              <p className="hint">The API key is read from this browser at the moment you click. It is never stored in source code or sent anywhere except Google.</p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Privacy note" icon={<LockKeyhole size={16} />} />
            <p className="px-5 py-4 text-xs leading-relaxed text-slate-400">
              This is a frontend-only app. A browser API key can be inspected by anyone with access to this device or the browser storage. Use a restricted Gemini key, keep it local, and remove it in Settings whenever you want.
            </p>
          </Card>
        </div>

        <Card className="xl:col-span-2">
          <CardHeader
            title={`${monthLabel(selectedMonth)} analysis`}
            subtitle="Ten-section honest monthly review"
            icon={<Sparkles size={16} />}
            action={report && <button className="btn-danger" onClick={() => setConfirmClear(true)}><Trash2 size={14} /> Clear</button>}
          />
          {report ? (
            <div className="px-5 py-2">
              <div className="mb-2 flex flex-wrap items-center gap-2 border-b border-white/[0.06] py-3 text-[11px] text-slate-500">
                <CheckCircle2 size={14} className="text-emerald-400" />
                Generated {new Date(report.generatedAt).toLocaleString()} · {report.model}
              </div>
              <article className="report-prose pb-6">{report.content}</article>
            </div>
          ) : (
            <div className="flex min-h-[340px] flex-col items-center justify-center px-8 py-14 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-400">
                <Bot size={28} />
              </div>
              <h3 className="text-sm font-semibold text-slate-200">Your analyst is ready</h3>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
                Configure your key, choose a model, then click Analyze. The report covers overview, spending, good and bad decisions, patterns, savings, debt, recommendations, a score out of 100 and a conclusion.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-1.5">
                {AI_SECTIONS.map((s) => <span key={s} className="chip !text-[10px]">{s}</span>)}
              </div>
              {!hasKey && <Link to="/settings" className="btn-primary mt-6"><KeyRound size={15} /> Configure API key</Link>}
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={async () => {
          const ok = await clearReport(selectedMonth)
          if (ok) notify('Saved report removed', 'info')
          return ok
        }}
        title="Delete this report?"
        message={`The saved AI analysis for ${monthLabel(selectedMonth)} will be removed. Your financial records are not affected.`}
      />
    </>
  )
}
