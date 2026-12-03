import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Bot, CheckCircle2, KeyRound, Loader2, LockKeyhole, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import {
  AI_PROVIDER,
  AI_SECTIONS,
  GROQ_MODEL,
  GROQ_MODEL_LABEL,
  buildPrompt,
  callGroq,
  getAIConfigStatus,
  type AIConfigSource,
} from '../lib/ai'
import { getMonthStats, monthTransactions, totalDebtRemaining, totalAccumulatedSavings } from '../lib/finance'
import { monthLabel } from '../lib/date'
import { mad } from '../lib/format'
import { Badge, Card, CardHeader, ConfirmDialog, PageHeader } from '../components/Primitives'

type ServerState = 'checking' | 'ready' | 'missing' | 'unknown'

export function Analyst() {
  const { data, selectedMonth, saveReport, clearReport, notify } = useFinance()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [server, setServer] = useState<ServerState>('checking')
  const [serverSource, setServerSource] = useState<AIConfigSource>(null)
  const [serverError, setServerError] = useState('')
  const report = data.reports[selectedMonth]
  const stats = getMonthStats(data, selectedMonth)
  const txCount = monthTransactions(data, selectedMonth).length

  useEffect(() => {
    const controller = new AbortController()
    getAIConfigStatus(controller.signal)
      .then((status) => {
        setServerSource(status.source)
        setServer(status.configured ? 'ready' : 'missing')
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setServer('unknown')
        setServerError(err instanceof Error ? err.message : 'Could not read the server configuration.')
      })
    return () => controller.abort()
  }, [])

  async function analyze() {
    setLoading(true)
    setError('')
    try {
      const prompt = buildPrompt(data, selectedMonth)
      const text = await callGroq(prompt)
      const saved = await saveReport(selectedMonth, text, GROQ_MODEL)
      if (!saved) {
        setError('Groq returned an analysis, but it could not be saved to your account. The full error is shown in the sync banner.')
        return
      }
      notify('Groq analysis ready')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while contacting Groq.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="On-demand financial analysis"
        title="Groq Financial Analyst"
        description={`A personal monthly report written from your actual records for ${monthLabel(selectedMonth)}. Nothing is sent until you press Analyze.`}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Analysis setup" subtitle="Runs only when you click" icon={<Bot size={16} />} />
            <div className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">Provider</span>
                  <Badge tone="positive">{AI_PROVIDER}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                  <span className="text-xs text-slate-400">Model</span>
                  <span className="break-all text-right font-mono text-[11px] font-semibold text-slate-200">{GROQ_MODEL}</span>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm text-slate-300">
                    {server === 'checking' ? (
                      <Loader2 size={16} className="animate-spin text-slate-400" />
                    ) : server === 'ready' ? (
                      <CheckCircle2 size={16} className="text-emerald-400" />
                    ) : (
                      <AlertTriangle size={16} className={server === 'missing' ? 'text-amber-400' : 'text-slate-400'} />
                    )}
                    API key
                  </div>
                  {server === 'checking' && <Badge tone="neutral">Checking…</Badge>}
                  {server === 'ready' && (
                    <Badge tone="positive">{serverSource === 'session' ? 'Session key' : 'Server key'}</Badge>
                  )}
                  {server === 'missing' && <Badge tone="warning">Missing</Badge>}
                  {server === 'unknown' && <Badge tone="neutral">Unavailable</Badge>}
                </div>
                {server === 'missing' && (
                  <p className="mt-2 break-words text-[11px] leading-relaxed text-amber-200/80">
                    Add your Groq API key in{' '}
                    <Link to="/settings" className="font-semibold text-emerald-400 hover:text-emerald-300">
                      Settings → AI configuration
                    </Link>
                    , save it and test the connection.
                  </p>
                )}
                {server === 'unknown' && (
                  <p className="mt-2 break-words text-[11px] leading-relaxed text-slate-500">{serverError || 'The server check is not available right now.'}</p>
                )}
              </div>

              <button className="btn-primary w-full" onClick={analyze} disabled={loading || server === 'missing'}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {loading ? 'Analyzing…' : report ? 'Regenerate report' : 'Analyze this month'}
              </button>
              {error && (
                <div className="break-words rounded-xl border border-red-500/25 bg-red-500/[0.07] p-3 text-xs leading-relaxed text-red-300">
                  <AlertTriangle size={14} className="mb-1.5" /> {error}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="What will be sent" subtitle="Only on Analyze" icon={<ShieldCheck size={16} />} />
            <div className="space-y-2.5 px-4 py-4 text-xs text-slate-400 sm:px-5">
              <div className="flex flex-wrap justify-between gap-2"><span>Transactions for the month</span><span className="font-semibold text-slate-200">{txCount}</span></div>
              <div className="flex flex-wrap justify-between gap-2"><span>Income / expenses / savings</span><span className="min-w-0 break-words text-right font-semibold text-slate-200">{mad(stats.income)} / {mad(stats.expenses)} / {mad(stats.savings)}</span></div>
              <div className="flex flex-wrap justify-between gap-2"><span>Debt & savings totals</span><span className="min-w-0 break-words text-right font-semibold text-slate-200">{mad(totalDebtRemaining(data))} / {mad(totalAccumulatedSavings(data))}</span></div>
              <div className="flex flex-wrap justify-between gap-2"><span>Your monthly notes</span><span className="font-semibold text-slate-200">Included if written</span></div>
              <p className="hint">Your financial data is sent to our secure server route, which calls Groq with the key configured in Settings. Nothing is sent until you click Analyze.</p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Privacy note" icon={<LockKeyhole size={16} />} />
            <p className="break-words px-4 py-4 text-xs leading-relaxed text-slate-400 sm:px-5">
              The Groq API key is kept only in a Secure, HttpOnly session cookie for this browser or in the server environment. It is never written to Supabase, localStorage, URLs or logs, and it is only used when you request an analysis.
            </p>
          </Card>
        </div>

        <Card className="min-w-0 xl:col-span-2">
          <CardHeader
            title={`${monthLabel(selectedMonth)} analysis`}
            subtitle="Ten-section honest monthly review"
            icon={<Sparkles size={16} />}
            action={report && <button className="btn-danger" onClick={() => setConfirmClear(true)}><Trash2 size={14} /> Clear</button>}
          />
          {report ? (
            <div className="px-4 py-2 sm:px-5">
              <div className="mb-2 flex flex-wrap items-center gap-2 border-b border-white/[0.06] py-3 text-[11px] text-slate-500">
                <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />
                <span className="break-words">Generated {new Date(report.generatedAt).toLocaleString()} · {report.model}</span>
              </div>
              <article className="report-prose break-words pb-6">{report.content}</article>
            </div>
          ) : (
            <div className="flex min-h-[320px] flex-col items-center justify-center px-4 py-12 text-center sm:min-h-[340px] sm:px-8 sm:py-14">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-400 sm:h-16 sm:w-16">
                <Bot size={26} />
              </div>
              <h3 className="text-sm font-semibold text-slate-200">Your Groq analyst is ready</h3>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
                Configure your key in Settings, then click Analyze. The report covers overview, spending, good and bad decisions, patterns, savings, debt, recommendations, a score out of 100 and a conclusion.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-1.5">
                {AI_SECTIONS.map((s) => <span key={s} className="chip !text-[10px]">{s}</span>)}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-500">
                <KeyRound size={14} /> {GROQ_MODEL_LABEL} · {AI_PROVIDER}
                <Link to="/settings" className="font-semibold text-emerald-400 hover:text-emerald-300">AI settings →</Link>
              </div>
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
