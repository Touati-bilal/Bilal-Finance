import { Suspense, lazy } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { FinanceProvider } from './context/FinanceContext'
import { Layout } from './components/Layout'
import { AuthPage } from './pages/Auth'
import { ResetPasswordPage } from './pages/ResetPassword'

const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })))
const Transactions = lazy(() => import('./pages/Transactions').then((m) => ({ default: m.Transactions })))
const Budget = lazy(() => import('./pages/Budget').then((m) => ({ default: m.Budget })))
const Debts = lazy(() => import('./pages/Debts').then((m) => ({ default: m.Debts })))
const Savings = lazy(() => import('./pages/Savings').then((m) => ({ default: m.Savings })))
const Reports = lazy(() => import('./pages/Reports').then((m) => ({ default: m.Reports })))
const Analyst = lazy(() => import('./pages/Analyst').then((m) => ({ default: m.Analyst })))
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })))

function PageLoader() {
  return (
    <div className="flex h-64 items-center justify-center gap-2 text-sm text-slate-500">
      <Loader2 size={17} className="animate-spin text-emerald-400" /> Loading page…
    </div>
  )
}

function BootLoader() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[#050505] text-slate-300">
      <img src="assets/logo.png" alt="" className="h-20 w-20 animate-pulse" />
      <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin text-emerald-400" /> Loading Bilal Finance…</div>
    </div>
  )
}

function ProtectedApp() {
  const { status, recovery } = useAuth()
  if (status === 'loading') return <BootLoader />
  if (status === 'anonymous') return <AuthPage />
  if (recovery) return <ResetPasswordPage />

  return (
    <FinanceProvider>
      <Layout>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/transactions" element={<Transactions />} />
            <Route path="/budget" element={<Budget />} />
            <Route path="/debts" element={<Debts />} />
            <Route path="/savings" element={<Savings />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/analyst" element={<Analyst />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </FinanceProvider>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <ProtectedApp />
      </HashRouter>
    </AuthProvider>
  )
}
