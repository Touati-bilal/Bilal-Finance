import { describe, expect, it } from 'vitest'
import type { AppData, Transaction } from '../types'
import {
  budgetVsActual,
  debtForecast,
  debtProgress,
  debtRemaining,
  getMonthStats,
  isValidBackup,
  monthComparison,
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

describe('backups', () => {
  it('accepts a valid backup and rejects corrupted files', () => {
    const data = seedData()
    expect(isValidBackup(JSON.parse(JSON.stringify(data)))).toBe(true)
    expect(isValidBackup({ version: 1, settings: {} })).toBe(false)
    expect(isValidBackup(null)).toBe(false)
  })
})
