import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { clearGroqSessionKey } from '../lib/groqSession'
import { supabase } from '../lib/supabase'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

const RECOVERY_KEY = 'bilalfinance:recovery-pending:v1'

/**
 * The origin + path the app is served from, without the hash route. Supabase
 * appends its callback query string here, so the URL must be in the project's
 * redirect allow-list.
 */
function appBaseUrl(): string {
  return `${window.location.origin}${window.location.pathname}`
}

function hasRecoveryMarker(): boolean {
  try {
    return localStorage.getItem(RECOVERY_KEY) === '1'
  } catch {
    return false
  }
}

function setRecoveryMarker(active: boolean): void {
  try {
    if (active) localStorage.setItem(RECOVERY_KEY, '1')
    else localStorage.removeItem(RECOVERY_KEY)
  } catch {
    /* private browsing can block storage */
  }
}

interface AuthContextValue {
  status: AuthStatus
  user: User | null
  session: Session | null
  /** True while the user arrived from a password-recovery email link. */
  recovery: boolean
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error: string | null; needsConfirmation: boolean }>
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<string | null>
  updatePassword: (password: string) => Promise<string | null>
  cancelRecovery: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    let mounted = true

    // Subscribe first so a recovery event fired during URL detection is not
    // missed, then restore the persisted session.
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (!mounted) return
      setSession(next)
      setStatus(next ? 'authenticated' : 'anonymous')
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMarker(true)
        setRecovery(true)
      }
      if (event === 'SIGNED_OUT') {
        setRecoveryMarker(false)
        setRecovery(false)
      }
    })

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setStatus(data.session ? 'authenticated' : 'anonymous')
      if (data.session && hasRecoveryMarker()) setRecovery(true)
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signUp = useCallback(async (email: string, password: string, displayName?: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName ?? '' }, emailRedirectTo: appBaseUrl() },
    })
    if (error) return { error: error.message, needsConfirmation: false }
    return { error: null, needsConfirmation: !data.session }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return error.message
    // A different account may use this browser next. Never carry a Groq key
    // across an explicit sign-in boundary.
    await clearGroqSessionKey()
    setRecoveryMarker(false)
    setRecovery(false)
    return null
  }, [])

  const signOut = useCallback(async () => {
    await clearGroqSessionKey()
    setRecoveryMarker(false)
    setRecovery(false)
    await supabase.auth.signOut()
  }, [])

  const resetPassword = useCallback(async (email: string) => {
    // Remember that this browser is expecting a recovery link so the app can
    // show the "new password" screen even if the recovery event raced startup.
    setRecoveryMarker(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: appBaseUrl(),
    })
    if (error) setRecoveryMarker(false)
    return error ? error.message : null
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return error.message
    // The password is already changed: clear the persistent marker so a reload
    // opens the app normally, while this screen stays open to confirm success.
    setRecoveryMarker(false)
    return null
  }, [])

  const cancelRecovery = useCallback(() => {
    setRecoveryMarker(false)
    setRecovery(false)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user: session?.user ?? null,
      session,
      recovery,
      signUp,
      signIn,
      signOut,
      resetPassword,
      updatePassword,
      cancelRecovery,
    }),
    [status, session, recovery, signUp, signIn, signOut, resetPassword, updatePassword, cancelRecovery],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
