import { useState, type FormEvent } from 'react'
import { ArrowLeft, CheckCircle2, Loader2, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

type Mode = 'login' | 'signup' | 'reset'

export function AuthPage() {
  const { signIn, signUp, resetPassword } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setMessage('')
    if (!email.trim() || (mode !== 'reset' && !password)) return
    setBusy(true)
    try {
      if (mode === 'login') {
        const err = await signIn(email.trim(), password)
        if (err) setError(err)
      } else if (mode === 'signup') {
        const result = await signUp(email.trim(), password, name.trim())
        if (result.error) setError(result.error)
        else if (result.needsConfirmation) {
          setMessage('Check your email to confirm your account, then sign in.')
          setMode('login')
        } else {
          setMessage('Account created. You are signed in.')
        }
      } else {
        const err = await resetPassword(email.trim())
        if (err) setError(err)
        else setMessage('Password reset link sent. Open it on this device to choose a new password.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#050505] px-5 py-10 text-slate-100">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <img src="assets/logo.png" alt="Bilal Finance" className="h-20 w-20 rounded-2xl shadow-[0_12px_40px_-12px_rgba(16,185,129,.7)]" />
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Bilal<span className="text-emerald-400">.</span> Finance</h1>
          <p className="mt-1 text-sm text-slate-400">Your money, everywhere. Synced securely.</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0c0e10] p-6 shadow-2xl">
          <div className="mb-5 flex items-center gap-2 text-emerald-400">
            <ShieldCheck size={18} />
            <span className="text-sm font-semibold">
              {mode === 'login' ? 'Sign in to your account' : mode === 'signup' ? 'Create your account' : 'Reset password'}
            </span>
          </div>

          <form onSubmit={submit} className="space-y-4">
            {mode === 'signup' && (
              <label className="block">
                <span className="mb-1.5 flex items-center gap-2 text-xs font-medium text-slate-400"><UserRound size={14} /> Name</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" />
              </label>
            )}
            <label className="block">
              <span className="mb-1.5 flex items-center gap-2 text-xs font-medium text-slate-400"><Mail size={14} /> Email</span>
              <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            </label>
            {mode !== 'reset' && (
              <label className="block">
                <span className="mb-1.5 flex items-center gap-2 text-xs font-medium text-slate-400"><LockKeyhole size={14} /> Password</span>
                <input className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
              </label>
            )}

            {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
            {message && <p className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300"><CheckCircle2 size={15} /> {message}</p>}

            <button className="btn-primary flex w-full items-center justify-center gap-2" disabled={busy}>
              {busy && <Loader2 size={16} className="animate-spin" />}
              {mode === 'login' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
            </button>
          </form>

          <div className="mt-5 flex flex-col gap-2 text-center text-sm">
            {mode === 'login' && (
              <>
                <button className="text-emerald-400 hover:underline" onClick={() => setMode('reset')}>Forgot password?</button>
                <p className="text-slate-500">New here? <button className="font-medium text-emerald-400 hover:underline" onClick={() => setMode('signup')}>Create an account</button></p>
              </>
            )}
            {mode !== 'login' && (
              <button className="inline-flex items-center justify-center gap-1 text-slate-400 hover:text-slate-200" onClick={() => setMode('login')}>
                <ArrowLeft size={14} /> Back to sign in
              </button>
            )}
          </div>
        </div>

        <p className="mt-6 text-center text-xs leading-relaxed text-slate-600">
          Your financial data is protected by Row Level Security. Only you can access your records.
        </p>
      </div>
    </div>
  )
}
