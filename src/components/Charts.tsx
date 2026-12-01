import type { ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { BudgetActualRow, CategoryTotal, TrendPoint } from '../lib/finance'
import { EmptyState } from './Primitives'
import { mad, num } from '../lib/format'
import { BarChart3 } from 'lucide-react'

const tooltip = {
  contentStyle: {
    background: '#181c21',
    border: '1px solid #2a3038',
    borderRadius: 12,
    fontSize: 12,
    boxShadow: '0 16px 40px rgba(0,0,0,.5)',
  },
  labelStyle: { color: '#f1f5f9', fontWeight: 600, marginBottom: 4 },
  itemStyle: { color: '#cbd5e1' },
  cursor: { fill: 'rgba(255,255,255,0.03)' },
}

const axis = { tick: { fill: '#7c8794', fontSize: 11 }, axisLine: false, tickLine: false } as const
const grid = { stroke: 'rgba(255,255,255,.06)', strokeDasharray: '4 4', vertical: false } as const
const PIE_COLORS = ['#10b981', '#f43f5e', '#38bdf8', '#f59e0b', '#a78bfa', '#fb7185', '#34d399', '#94a3b8', '#e879f9', '#facc15']

function ChartEmpty({ title = 'No data for this chart' }: { title?: string }) {
  return (
    <EmptyState
      icon={<BarChart3 size={22} />}
      title={title}
      description="Record a transaction for this period and the chart will fill in automatically."
    />
  )
}

function Frame({ children, height = 260 }: { children: ReactNode; height?: number }) {
  return (
    <div className="min-w-0 px-2 pb-3 pt-4" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
    </div>
  )
}

export function SpendingTrendChart({ data }: { data: TrendPoint[] }) {
  if (!data.some((d) => d.expenses > 0 || d.savings > 0)) return <ChartEmpty />
  return (
    <Frame>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#f43f5e" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="saveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid} />
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={52} tickFormatter={(v: number) => num(v)} />
        <Tooltip {...tooltip} formatter={(value, name) => [mad(Number(value)), name === 'expenses' ? 'Expenses' : 'Savings']} />
        <Area type="monotone" dataKey="expenses" stroke="#f43f5e" strokeWidth={2} fill="url(#expenseFill)" dot={{ r: 3, fill: '#f43f5e' }} />
        <Area type="monotone" dataKey="savings" stroke="#10b981" strokeWidth={2} fill="url(#saveFill)" dot={{ r: 3, fill: '#10b981' }} />
      </AreaChart>
    </Frame>
  )
}

export function CategoryPieChart({ data }: { data: CategoryTotal[] }) {
  if (data.length === 0) return <ChartEmpty title="No expenses to break down" />
  return (
    <div className="relative">
      <Frame>
        <PieChart>
          <Pie data={data} dataKey="amount" nameKey="category" innerRadius="52%" outerRadius="78%" paddingAngle={3} stroke="none">
            {data.map((entry, i) => (
              <Cell key={entry.category} fill={PIE_COLORS[i % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip {...tooltip} formatter={(value) => [mad(Number(value)), 'Spent']} />
        </PieChart>
      </Frame>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-4">
        <span className="text-[10px] uppercase tracking-widest text-slate-500">Total</span>
        <span className="text-lg font-bold text-slate-100">{num(data.reduce((s, d) => s + d.amount, 0))}</span>
      </div>
    </div>
  )
}

export function SavingsGrowthChart({ data }: { data: TrendPoint[] }) {
  if (!data.some((d) => d.savings > 0)) return <ChartEmpty title="No savings recorded yet" />
  return (
    <Frame>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="growthFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity={0.4} />
            <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid} />
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={52} tickFormatter={(v: number) => num(v)} />
        <Tooltip {...tooltip} formatter={(value) => [mad(Number(value)), 'Accumulated']} />
        <Area type="monotone" dataKey="savings" stroke="#10b981" strokeWidth={2.5} fill="url(#growthFill)" dot={{ r: 3, fill: '#10b981' }} />
      </AreaChart>
    </Frame>
  )
}

export function DebtReductionChart({ data }: { data: TrendPoint[] }) {
  if (!data.some((d, i) => i > 0 && d.debtPayments !== data[i - 1].debtPayments)) {
    return <ChartEmpty title="No debt payments recorded yet" />
  }
  return (
    <Frame>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="debtFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid} />
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={52} tickFormatter={(v: number) => num(v)} />
        <Tooltip {...tooltip} formatter={(value) => [mad(Number(value)), 'Debt remaining']} />
        <Area type="stepAfter" dataKey="debtPayments" stroke="#f59e0b" strokeWidth={2.5} fill="url(#debtFill)" dot={{ r: 3, fill: '#f59e0b' }} />
      </AreaChart>
    </Frame>
  )
}

export function IncomeVsExpensesChart({ data }: { data: TrendPoint[] }) {
  if (!data.some((d) => d.income > 0 || d.expenses > 0)) return <ChartEmpty />
  return (
    <Frame>
      <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }} barGap={3}>
        <CartesianGrid {...grid} />
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={52} tickFormatter={(v: number) => num(v)} />
        <Tooltip {...tooltip} formatter={(value, name) => [mad(Number(value)), name === 'income' ? 'Income' : 'Expenses']} />
        <Bar dataKey="income" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={22} />
        <Bar dataKey="expenses" fill="#f43f5e" radius={[5, 5, 0, 0]} maxBarSize={22} />
      </BarChart>
    </Frame>
  )
}

export function BudgetVsActualChart({ data }: { data: BudgetActualRow[] }) {
  if (data.length === 0) return <ChartEmpty title="No planned or actual spending" />
  return (
    <Frame height={Math.max(260, data.length * 42)}>
      <BarChart data={data} layout="vertical" margin={{ top: 8, right: 24, left: 8, bottom: 0 }} barGap={2}>
        <CartesianGrid {...grid} vertical />
        <XAxis type="number" {...axis} tickFormatter={(v: number) => num(v)} />
        <YAxis type="category" dataKey="category" {...axis} width={100} />
        <Tooltip {...tooltip} formatter={(value, name) => [mad(Number(value)), name === 'planned' ? 'Planned' : 'Actual']} />
        <Bar dataKey="planned" fill="#38bdf8" radius={[0, 5, 5, 0]} barSize={9} />
        <Bar dataKey="actual" fill="#f43f5e" radius={[0, 5, 5, 0]} barSize={9} />
      </BarChart>
    </Frame>
  )
}
