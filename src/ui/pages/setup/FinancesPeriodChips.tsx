import { listFinancesPeriodChips, periodLabel } from '../../../engine/accountSnapshots'
import { usePlan } from '../../../store/selectors'
import { useUiStore } from '../../../store/uiStore'
import { cn } from '../../cn'

export function FinancesPeriodChips({ className }: { className?: string }) {
  const plan = usePlan()
  const view = useUiStore((s) => s.financesPeriod)
  const setView = useUiStore((s) => s.setFinancesPeriod)
  const chips = listFinancesPeriodChips(plan)

  return (
    <div className={cn('flex min-w-0 max-w-full items-center gap-2', className)}>
      <span className="hidden shrink-0 text-xs text-muted sm:inline">View as of</span>
      <div
        className="chip-carousel flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain pb-0.5"
        role="group"
        aria-label="View finances as of"
      >
        {chips.map((key) => {
          const active = view === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              className={cn(
                'shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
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