import { describe, expect, it } from 'vitest'
import type { Debt } from '../types'
import { isDebtArchived } from './finance'
import { debtToRow, rowToDebt } from './cloudSchema'

function completedDebt(): Debt {
  return {
    id: 'debt_test',
    name: 'Test debt',
    initialAmount: 1000,
    monthlyPayment: 100,
    startDate: '2027-01-01',
    expectedEndDate: '',
    creditor: '',
    notes: '',
    status: 'completed',
    completedAt: '2027-02-10',
    createdAt: '2027-01-01T00:00:00.000Z',
  }
}

describe('debt cloud mapping', () => {
  it('writes the completed status and completion date to Supabase columns', () => {
    const row = debtToRow(completedDebt(), 'user-id')
    expect(row.status).toBe('completed')
    expect(row.completed_at).toBe('2027-02-10')
    expect(row.start_date).toBe('2027-01-01')
    expect(row.expected_end_date).toBeNull()
  })

  it('reads the completed status and completion date back into the app model', () => {
    const row = { ...debtToRow(completedDebt(), 'user-id'), source_id: 'debt_test' }
    const debt = rowToDebt(row)
    expect(debt.status).toBe('completed')
    expect(debt.completedAt).toBe('2027-02-10')
    expect(isDebtArchived(debt)).toBe(true)
  })
})
