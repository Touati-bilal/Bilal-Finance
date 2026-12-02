import { useState, type FormEvent } from 'react'
import { CheckCircle2, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

/**
 * Shown after the user opens a password-recovery email link. Supabase has
 * already created a temporary recovery session (PKCE), so the only task here
 * is choosing a new password.
 */
export function ResetPasswordPage() {
  const { updatePassword, cancelRecovery, user } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 6) return setError('Use at least 6 characters.')
    if (password !== confirm) return setError('The two passwords do not match.')
    setBusy(true)
    try {
      const err = await updatePassword(password)
      if (err) setError(err)
      else setDone(true)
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
          <p className="mt-1 text-sm text-slate-400">{done ? 'Password updated' : 'Choose a new password'}</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0c0e10] p-6 shadow-2xl">
          {done ? (
            <div className="space-y-4 text-center">
              <CheckCircle2 size={34} className="mx-auto text-emerald-400" />
              <p className="text-sm text-slate-300">
                Your password has been changed{user?.email ? ` for ${user.email}` : ''}. You are signed in on this device.
              </p>
              <button className="btn-primary w-full" onClick={cancelRecovery}>Continue to Bilal Finance</button>
            </div>
          ) : (
            <>
              <div className="mb-5 flex items-center gap-2 text-emerald-400">
                <ShieldCheck size={18} />
                <span className="text-sm font-semibold">Set a new password</span>
              </div>
              <form onSubmit={submit} className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 flex items-center gap-2 text-xs font-medium text-slate-400"><LockKeyhole size={14} /> New password</span>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete="new-password"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 flex items-center gap-2 text-xs font-medium text-slate-400"><LockKeyhole size={14} /> Confirm password</span>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Type it again"
                    autoComplete="new-password"
                  />
                </label>
                {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
                <button className="btn-primary flex w-full items-center justify-center gap-2" disabled={busy}>
                  {busy && <Loader2 size={16} className="animate-spin" />}
                  Update password
                </button>
                <button type="button" className="w-full text-center text-sm text-slate-500 hover:text-slate-300" onClick={cancelRecovery}>
                  Cancel and return to the app
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
