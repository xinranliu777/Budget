import { listFinancesPeriodChips, periodLabel, type FinancesPeriodView } from '../../../engine/accountSnapshots'
import { usePlan } from '../../../store/selectors'
import { useUiStore } from '../../../store/uiStore'
import { cn } from '../../cn'

export function FinancesPeriodChips() {
  const plan = usePlan()
  const view = useUiStore((s) => s.financesPeriod)
  const setView = useUiStore((s) => s.setFinancesPeriod)
  const chips = listFinancesPeriodChips(plan)

  return (
    <div className="glass rounded-2xl px-4 py-3">
      <p className="mb-2 text-xs text-muted">View finances as of</p>
      <div className="flex flex-wrap items-center gap-1">
        {chips.map((key) => {
          const active = view === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              className={cn(
                'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
                active ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink',
              )}
            >
              {periodLabel(key)}
            </button>
          )
        })}
      </div>
    </div>
  )
}