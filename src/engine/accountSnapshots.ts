import type { Actuals, MonthKey, PeriodAccountSnapshot, PeriodRef, Plan } from '../model/types'
import { toUSD } from './money'

function monthKey(d: Date): MonthKey {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const CURRENT_VIEW = 'current' as const
export type AccountsPeriodView = typeof CURRENT_VIEW | string

/** `y:2026` or `m:2026-11` */
export function periodRefKey(ref: PeriodRef): string {
  if (ref.kind === 'year') return `y:${ref.year}`
  const m = ref.month ?? 1
  return `m:${ref.year}-${String(m).padStart(2, '0')}`
}

export function parsePeriodRefKey(key: string): PeriodRef | null {
  const y = /^y:(\d{4})$/.exec(key)
  if (y) return { kind: 'year', year: Number(y[1]) }
  const m = /^m:(\d{4})-(\d{2})$/.exec(key)
  if (m) return { kind: 'month', year: Number(m[1]), month: Number(m[2]) }
  return null
}

export function periodLabel(key: string): string {
  if (key === CURRENT_VIEW) return 'Current'
  const ref = parsePeriodRefKey(key)
  if (!ref) return key
  if (ref.kind === 'year') return String(ref.year)
  return `${ref.year}-${String(ref.month).padStart(2, '0')}`
}

export function accountBalancesRecord(plan: Plan): Record<string, number> {
  return Object.fromEntries(plan.accounts.map((a) => [a.id, a.balance]))
}

function snapshotMap(actuals: Actuals): Map<string, PeriodAccountSnapshot> {
  return new Map(actuals.periodSnapshots.map((s) => [s.key, s]))
}

function balancesFromManualSnap(plan: Plan, balances: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const a of plan.accounts) {
    const v = balances[a.id]
    if (typeof v === 'number' && Number.isFinite(v)) out[a.id] = v
    else out[a.id] = a.balance
  }
  return out
}

function bestManualSnapshot(plan: Plan, onOrAfter: string, before?: string): Actuals['snapshots'][number] | null {
  let best: Actuals['snapshots'][number] | null = null
  for (const s of plan.actuals.snapshots) {
    if (s.date < onOrAfter) continue
    if (before && s.date >= before) continue
    if (!best || s.date < best.date) best = s
  }
  return best
}

function latestManualBefore(plan: Plan, before: string): Actuals['snapshots'][number] | null {
  let best: Actuals['snapshots'][number] | null = null
  for (const s of plan.actuals.snapshots) {
    if (s.date >= before) continue
    if (!best || s.date > best.date) best = s
  }
  return best
}

/** Derive opening balances for Jan 1 of `year`. */
function deriveYearOpenBalances(plan: Plan, year: number, map: Map<string, PeriodAccountSnapshot>): Record<string, number> {
  const jan1 = `${year}-01-01`
  const inYear = bestManualSnapshot(plan, jan1, `${year + 1}-01-01`)
  if (inYear) return balancesFromManualSnap(plan, inYear.balances)

  const prevKey = periodRefKey({ kind: 'year', year: year - 1 })
  const prev = map.get(prevKey)
  if (prev) return { ...prev.balances }

  const beforeYear = latestManualBefore(plan, jan1)
  if (beforeYear) return balancesFromManualSnap(plan, beforeYear.balances)

  if (year === plan.settings.planYear) return accountBalancesRecord(plan)
  return accountBalancesRecord(plan)
}

/** Months elapsed in the plan's calendar year (0 = January). */
export function monthsIntoPlanYear(plan: Plan, now: MonthKey = monthKey(new Date())): number {
  const start = `${plan.settings.planYear}-01` as MonthKey
  if (now < start) return 0
  const [y] = now.split('-').map(Number)
  if (y > plan.settings.planYear) return 12
  return Math.min(12, Math.max(0, (Number(now.split('-')[1]) - 1)))
}

/** Scale for remaining contributions in the plan year (1 = full year left). */
export function remainingYearFlowScale(plan: Plan, now: MonthKey = monthKey(new Date())): number {
  const planYear = plan.settings.planYear
  if (Number(now.slice(0, 4)) !== planYear) return 1
  const elapsed = monthsIntoPlanYear(plan, now)
  return Math.max(0, (12 - elapsed) / 12)
}

/** Create missing year (and month-from-manual) snapshots; returns whether anything was added. */
export function ensurePeriodSnapshots(plan: Plan, now: Date = new Date()): boolean {
  const map = snapshotMap(plan.actuals)
  let added = false
  const cy = now.getFullYear()

  for (let year = plan.settings.planYear; year <= cy; year++) {
    const key = periodRefKey({ kind: 'year', year })
    if (!map.has(key)) {
      const snap: PeriodAccountSnapshot = {
        key,
        asOf: `${year}-01-01`,
        balances: deriveYearOpenBalances(plan, year, map),
        auto: true,
      }
      plan.actuals.periodSnapshots.push(snap)
      map.set(key, snap)
      added = true
    }
  }

  // Month snapshots from manual balance updates (Months page).
  for (const s of plan.actuals.snapshots) {
    const mk = s.date.slice(0, 7) as MonthKey
    const [y, m] = mk.split('-').map(Number)
    const key = periodRefKey({ kind: 'month', year: y, month: m })
    if (!map.has(key)) {
      const snap: PeriodAccountSnapshot = {
        key,
        asOf: s.date,
        balances: balancesFromManualSnap(plan, s.balances),
        auto: false,
      }
      plan.actuals.periodSnapshots.push(snap)
      map.set(key, snap)
      added = true
    }
  }

  return added
}

export function listYearPeriodViews(plan: Plan, now: Date = new Date()): string[] {
  const cy = now.getFullYear()
  const keys: string[] = []
  for (let y = plan.settings.planYear; y <= cy; y++) keys.push(periodRefKey({ kind: 'year', year: y }))
  return keys
}

export function listMonthPeriodViews(plan: Plan): string[] {
  return plan.actuals.periodSnapshots
    .filter((s) => s.key.startsWith('m:'))
    .map((s) => s.key)
    .sort()
}

export function periodBalances(plan: Plan, view: AccountsPeriodView): Record<string, number> {
  if (view === CURRENT_VIEW) return accountBalancesRecord(plan)
  const snap = plan.actuals.periodSnapshots.find((s) => s.key === view)
  if (!snap) return accountBalancesRecord(plan)
  const out: Record<string, number> = {}
  for (const a of plan.accounts) out[a.id] = snap.balances[a.id] ?? 0
  return out
}

export function accountBalanceUsd(plan: Plan, accountId: string, balances: Record<string, number>): number {
  const a = plan.accounts.find((x) => x.id === accountId)
  if (!a) return 0
  const b = balances[accountId] ?? 0
  return toUSD(b, a.currency, plan.settings.fxCadPerUsd)
}

export function balanceDeltaUsd(plan: Plan, accountId: string, fromView: string, toView: AccountsPeriodView = CURRENT_VIEW): number {
  const from = periodBalances(plan, fromView)
  const to = periodBalances(plan, toView)
  return accountBalanceUsd(plan, accountId, to) - accountBalanceUsd(plan, accountId, from)
}

export function defaultComparePeriod(plan: Plan): string {
  return periodRefKey({ kind: 'year', year: plan.settings.planYear })
}