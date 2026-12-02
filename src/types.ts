export const TX_TYPES = ['expense', 'income', 'savings', 'debt_payment'] as const
export type TxType = (typeof TX_TYPES)[number]

export const TX_TYPE_LABELS: Record<TxType, string> = {
  expense: 'Expense',
  income: 'Income',
  savings: 'Savings deposit',
  debt_payment: 'Debt payment',
}

export interface Transaction {
  id: string
  type: TxType
  title: string
  amount: number
  category: string
  /** YYYY-MM-DD */
  date: string
  note: string
  debtId?: string
  goalId?: string
  createdAt: string
}

export type DebtStatus = 'active' | 'completed'

export interface Debt {
  id: string
  name: string
  /** Balance when tracking started (not a guess — the known outstanding amount). */
  initialAmount: number
  monthlyPayment: number
  startDate: string
  expectedEndDate: string
  creditor: string
  notes: string
  /** Derived from confirmed payments. Never set manually. */
  status: DebtStatus
  /** YYYY-MM-DD of the payment that made total paid reach the original amount. */
  completedAt?: string
  createdAt: string
}

export type GoalStatus = 'active' | 'completed' | 'paused'

export interface SavingsGoal {
  id: string
  name: string
  targetAmount: number
  creationDate: string
  targetDate: string
  notes: string
  status: GoalStatus
  createdAt: string
}

export interface BudgetItem {
  id: string
  name: string
  planned: number
  category: string
}

export interface MonthRecord {
  /** YYYY-MM */
  key: string
  /** Base salary recorded for this month. Extra income transactions are added on top. */
  income: number
  savingsGoal: number
  notes: string
  bestDecisions: string
  mistakes: string
  budgetItems: BudgetItem[]
}

export interface SavedReport {
  month: string
  content: string
  model: string
  generatedAt: string
}

export interface Settings {
  monthlySalary: number
  currency: 'MAD'
  categories: string[]
  defaultBudgetItems: BudgetItem[]
  defaultSavingsGoal: number
  geminiModel: string
  aiKeyStorage: 'local' | 'session'
  /** Only populated when aiKeyStorage === 'local'. */
  aiApiKey: string
}

export interface AppData {
  version: 1
  settings: Settings
  months: MonthRecord[]
  transactions: Transaction[]
  debts: Debt[]
  goals: SavingsGoal[]
  reports: Record<string, SavedReport>
}
