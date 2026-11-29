import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useFinance } from '../context/FinanceContext'
import { START_MONTH, currentMonthKey, defaultMonthKey, monthLabel, monthsBetween, shiftMonth } from '../lib/date'

export function MonthPicker({ className = '' }: { className?: string }) {
  const { selectedMonth, setSelectedMonth } = useFinance()
  const max = shiftMonth([currentMonthKey(), selectedMonth].sort().at(-1) ?? defaultMonthKey(), 12)
  const options = monthsBetween(START_MONTH, max)
  const atStart = selectedMonth <= START_MONTH

  return (
    <div className={`inline-flex items-center gap-1 rounded-xl border border-white/10 bg-ink-850/80 p-1 ${className}`}>
      <button
        className="icon-btn h-8 w-8 disabled:opacity-30"
        onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
        disabled={atStart}
        aria-label="Previous month"
      >
        <ChevronLeft size={17} />
      </button>
      <div className="relative flex items-center gap-2 px-1">
        <CalendarDays size={15} className="shrink-0 text-emerald-400" />
        <select
          aria-label="Select month"
          className="cursor-pointer appearance-none bg-transparent pr-1 text-center text-xs font-semibold text-slate-100 outline-none sm:text-sm"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        >
          {options.map((key) => (
            <option key={key} value={key} className="bg-ink-850">
              {monthLabel(key)}
            </option>
          ))}
        </select>
      </div>
      <button
        className="icon-btn h-8 w-8"
        onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
        aria-label="Next month"
      >
        <ChevronRight size={17} />
      </button>
    </div>
  )
}
