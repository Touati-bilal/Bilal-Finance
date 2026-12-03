import { describe, expect, it } from 'vitest'
import type { AppData, Debt, Transaction } from '../types'
import {
  activeDebts,
  archivedDebts,
  budgetVsActual,
  completedDebts,
  debtCompletion,
  debtForecast,
  debtPaymentsFor,
  debtProgress,
  debtRemaining,
  getMonthStats,
  isDebtArchived,
  isValidBackup,
  monthComparison,
  reconcileDebtStatuses,
  seedData,
  totalAccumulatedSavings,
  totalDebtRemaining,
  trendData,
} from './finance'

function tx(data: AppData, t: Omit<Transaction, 'id' | 'createdAt'>): AppData {
  return {
    ...data,
    transactions: [
      ...data.transactions,
      { ...t, id: `t${data.transactions.length + 1}`, createdAt: new Date().toISOString() },
    ],
  }
}

function debt(id: string, initialAmount: number): Debt {
  return {
    id,
    name: id,
    initialAmount,
    monthlyPayment: 0,
    startDate: '2027-01-01',
    expectedEndDate: '',
    creditor: '',
    notes: '',
    status: 'active',
    completedAt: '',
    createdAt: new Date(0).toISOString(),
  }
}

function payment(debtId: string, amount: number, date: string) {
  return { type: 'debt_payment' as const, title: debtId, amount, category: 'Debt payment', date, note: '', debtId }
}

function twoDebts(): AppData {
  return { ...seedData(), debts: [debt('debt_a', 1000), debt('debt_b', 500)], transactions: [] }
}

describe('seeded baseline', () => {
  it('uses the real planned values without inventing transactions', () => {
    const data = seedData()
    const dec = getMonthStats(data, '2026-12')
    expect(data.transactions).toHaveLength(0)
    expect(dec.income).toBe(2200)
    expect(dec.expenses).toBe(0)
    expect(dec.remaining).toBe(2200)
    expect(dec.budgetTotal).toBe(768)
    expect(dec.savingsGoal).toBe(1000)
    expect(dec.plannedRemaining).toBe(432)
    expect(totalDebtRemaining(data)).toBe(6300)
  })
})

describe('monthly calculations', () => {
  it('never counts debt payments or savings as expenses', () => {
    let data = seedData()
    data = tx(data, { type: 'expense', title: 'Groceries', amount: 300, category: 'Food / Coffee', date: '2026-12-05', note: '' })
    data = tx(data, { type: 'savings', title: 'Savings', amount: 200, category: 'Savings', date: '2026-12-08', note: '' })
    data = tx(data, { type: 'debt_payment', title: 'PC Credit', amount: 1600, category: 'Debt', date: '2026-12-10', note: '', debtId: 'seed_pc_credit' })
    data = tx(data, { type: 'income', title: 'Extra work', amount: 100, category: 'Income', date: '2026-12-12', note: '' })

    const stats = getMonthStats(data, '2026-12')
    expect(stats.income).toBe(2300)
    expect(stats.incomeBase).toBe(2200)
    expect(stats.incomeExtra).toBe(100)
    expect(stats.expenses).toBe(300)
    expect(stats.savings).toBe(200)
    expect(stats.debtPayments).toBe(1600)
    expect(stats.remaining).toBe(200)
    expect(stats.txCount).toBe(4)
    expect(stats.categories).toEqual([{ category: 'Food / Coffee', amount: 300, percentage: 100 }])
  })

  it('keeps months isolated and accumulates savings across all time', () => {
    let data = seedData()
    data = tx(data, { type: 'savings', title: 'December saving', amount: 150, category: 'Savings', date: '2026-12-31', note: '' })
    data = tx(data, { type: 'savings', title: 'January saving', amount: 250, category: 'Savings', date: '2027-01-05', note: '' })

    expect(getMonthStats(data, '2026-12').savings).toBe(150)
    expect(getMonthStats(data, '2027-01').savings).toBe(250)
    expect(totalAccumulatedSavings(data)).toBe(400)
    expect(getMonthStats(data, '2027-01').income).toBe(2200)
  })

  it('compares the selected month to the previous month', () => {
    let data = seedData()
    data = tx(data, { type: 'expense', title: 'Bus', amount: 100, category: 'Transport', date: '2026-12-02', note: '' })
    data = tx(data, { type: 'expense', title: 'Bus', amount: 50, category: 'Transport', date: '2027-01-02', note: '' })
    const comparison = monthComparison(data, '2027-01')
    expect(comparison.current.expenses).toBe(50)
    expect(comparison.previous.expenses).toBe(100)
    expect(comparison.expenseDelta).toBe(-50)
  })

  it('groups planned and actual amounts by category', () => {
    let data = seedData()
    data = tx(data, { type: 'expense', title: 'ChatGPT', amount: 70, category: 'Subscriptions', date: '2026-12-02', note: '' })
    data = tx(data, { type: 'expense', title: 'Spotify', amount: 23, category: 'Subscriptions', date: '2026-12-03', note: '' })
    const row = budgetVsActual(data, '2026-12').find((r) => r.category === 'Subscriptions')
    expect(row?.planned).toBe(143)
    expect(row?.actual).toBe(93)
  })

  it('builds a trend without gaps for future months', () => {
    const rows = trendData(seedData(), '2027-03', 4)
    expect(rows.map((r) => r.key)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03'])
    expect(rows.every((r) => r.expenses === 0)).toBe(true)
  })
})

describe('debts and goals', () => {
  it('derives remaining balance from individual payments', () => {
    let data = seedData()
    const debt = data.debts[0]
    expect(debtRemaining(data, debt)).toBe(6300)
    data = tx(data, { type: 'debt_payment', title: 'PC Credit', amount: 1600, category: 'Debt', date: '2027-01-05', note: '', debtId: debt.id })
    data = tx(data, { type: 'debt_payment', title: 'PC Credit', amount: 1600, category: 'Debt', date: '2027-02-05', note: '', debtId: debt.id })
    expect(debtRemaining(data, debt)).toBe(3100)
    expect(debtProgress(data, debt)).toBeCloseTo((3200 / 6300) * 100, 5)
    expect(debtForecast(data, debt, '2027-02-05').months).toBe(2)
    expect(debtForecast(data, debt, '2027-02-05').payoffDate).toBe('2027-04-05')
    expect(totalDebtRemaining(data)).toBe(3100)
  })

  it('clamps overpayment at zero and reports a known payoff', () => {
    let data = seedData()
    data = tx(data, { type: 'debt_payment', title: 'PC Credit', amount: 7000, category: 'Debt', date: '2027-03-01', note: '', debtId: 'seed_pc_credit' })
    expect(debtRemaining(data, data.debts[0])).toBe(0)
    expect(debtProgress(data, data.debts[0])).toBe(100)
    expect(debtForecast(data, data.debts[0]).months).toBe(0)
  })
})

describe('automatic debt completion', () => {
  it('keeps a debt active while payments are partial', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 400, '2027-01-05'))

    data = reconcileDebtStatuses(data)
    expect(debtCompletion(data, data.debts[0]).status).toBe('active')
    expect(data.debts[0].completedAt ?? '').toBe('')
    expect(activeDebts(data).map((d) => d.id)).toEqual(['debt_a', 'debt_b'])
    expect(completedDebts(data)).toHaveLength(0)
    expect(totalDebtRemaining(data)).toBe(1100)
  })

  it('completes exactly when confirmed payments reach the original amount', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 400, '2027-01-05'))
    data = tx(data, payment('debt_a', 600, '2027-02-10'))

    data = reconcileDebtStatuses(data)
    const completed = data.debts.find((d) => d.id === 'debt_a')!
    expect(completed.status).toBe('completed')
    expect(completed.completedAt).toBe('2027-02-10')
    expect(debtRemaining(data, completed)).toBe(0)
    expect(activeDebts(data).map((d) => d.id)).toEqual(['debt_b'])
    expect(completedDebts(data).map((d) => d.id)).toEqual(['debt_a'])
    expect(totalDebtRemaining(data)).toBe(500)
  })

  it('never counts payments belonging to another debt', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 500, '2027-01-05'))
    data = tx(data, payment('debt_b', 500, '2027-01-06'))

    data = reconcileDebtStatuses(data)
    expect(data.debts.find((d) => d.id === 'debt_a')?.status).toBe('active')
    expect(data.debts.find((d) => d.id === 'debt_b')?.status).toBe('completed')
    expect(totalDebtRemaining(data)).toBe(500)
  })

  it('records the threshold payment date, not a later overpayment date', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 400, '2027-01-05'))
    data = tx(data, payment('debt_a', 600, '2027-02-10'))
    data = tx(data, payment('debt_a', 500, '2027-03-15'))

    data = reconcileDebtStatuses(data)
    expect(data.debts[0].completedAt).toBe('2027-02-10')
  })

  it('reactivates a completed debt when the crossing payment is deleted', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 400, '2027-01-05'))
    data = tx(data, payment('debt_a', 600, '2027-02-10'))
    data = reconcileDebtStatuses(data)
    expect(data.debts[0].status).toBe('completed')

    data = { ...data, transactions: data.transactions.slice(0, 1) }
    data = reconcileDebtStatuses(data)
    expect(data.debts[0].status).toBe('active')
    expect(data.debts[0].completedAt ?? '').toBe('')
    expect(totalDebtRemaining(data)).toBe(1100)
  })

  it('reactivates a completed debt when its payment is edited below the balance', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 1000, '2027-01-05'))
    data = reconcileDebtStatuses(data)
    expect(data.debts[0].status).toBe('completed')

    data = {
      ...data,
      transactions: data.transactions.map((t) => (t.id === 't1' ? { ...t, amount: 300 } : t)),
    }
    data = reconcileDebtStatuses(data)
    expect(data.debts[0].status).toBe('active')
    expect(debtRemaining(data, data.debts[0])).toBe(700)
  })

  it('raises the balance and restores active status when the original amount is corrected', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 1000, '2027-01-05'))
    data = reconcileDebtStatuses(data)
    expect(data.debts[0].status).toBe('completed')

    data = { ...data, debts: data.debts.map((d) => (d.id === 'debt_a' ? { ...d, initialAmount: 1500 } : d)) }
    data = reconcileDebtStatuses(data)
    expect(data.debts[0].status).toBe('active')
    expect(debtRemaining(data, data.debts[0])).toBe(500)
  })

  it('never archives a partially paid debt', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 999, '2027-01-05'))

    data = reconcileDebtStatuses(data)
    expect(isDebtArchived(data.debts[0])).toBe(false)
    expect(archivedDebts(data)).toHaveLength(0)
    expect(debtRemaining(data, data.debts[0])).toBe(1)
    expect(data.debts[0].completedAt ?? '').toBe('')
  })

  it('archives a fully paid debt with a zero balance and keeps its history', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 400, '2027-01-05'))
    data = tx(data, payment('debt_a', 600, '2027-02-10'))

    data = reconcileDebtStatuses(data)
    const archived = archivedDebts(data)[0]
    expect(archived.id).toBe('debt_a')
    expect(isDebtArchived(archived)).toBe(true)
    expect(archived.status).toBe('completed')
    expect(archived.completedAt).toBe('2027-02-10')
    expect(debtRemaining(data, archived)).toBe(0)
    expect(debtPaymentsFor(data, archived.id)).toHaveLength(2)
    expect(data.debts).toHaveLength(2)
  })

  it('restores an archived debt to the active list when a payment is removed', () => {
    let data = twoDebts()
    data = tx(data, payment('debt_a', 1000, '2027-01-05'))
    data = reconcileDebtStatuses(data)
    expect(archivedDebts(data).map((d) => d.id)).toEqual(['debt_a'])

    data = { ...data, transactions: [] }
    data = reconcileDebtStatuses(data)
    expect(archivedDebts(data)).toHaveLength(0)
    expect(activeDebts(data).map((d) => d.id)).toEqual(['debt_a', 'debt_b'])
    expect(data.debts[0].status).toBe('active')
    expect(data.debts[0].completedAt ?? '').toBe('')
  })
})

describe('backups', () => {
  it('accepts a valid backup and rejects corrupted files', () => {
    const data = seedData()
    expect(isValidBackup(JSON.parse(JSON.stringify(data)))).toBe(true)
    expect(isValidBackup({ version: 1, settings: {} })).toBe(false)
    expect(isValidBackup(null)).toBe(false)
  })
})
