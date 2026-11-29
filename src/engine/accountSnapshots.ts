import type { Actuals, MonthKey, PeriodRef, Plan, PlanSnapshot } from '../model/types'
import { toUSD } from './money'

function monthKey(d: Date): MonthKey {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const CURRENT_VIEW = 'current' as const
export type FinancesPeriodView = typeof CURRENT_VIEW | string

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

function snapKey(s: PlanSnapshot): string {
  return periodRefKey(s.period)
}

function snapshotMap(actuals: Actuals): Map<string, PlanSnapshot> {
  return new Map(actuals.planSnapshots.map((s) => [snapKey(s), s]))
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

function deriveYearOpenBalances(plan: Plan, year: number, map: Map<string, PlanSnapshot>): Record<string, number> {
  const jan1 = `${year}-01-01`
  const inYear = bestManualSnapshot(plan, jan1, `${year + 1}-01-01`)
  if (inYear) return balancesFromManualSnap(plan, inYear.balances)

  const prev = map.get(periodRefKey({ kind: 'year', year: year - 1 }))
  if (prev) return { ...prev.accountBalances }

  const beforeYear = latestManualBefore(plan, jan1)
  if (beforeYear) return balancesFromManualSnap(plan, beforeYear.balances)

  if (year === plan.settings.planYear) return accountBalancesRecord(plan)
  return accountBalancesRecord(plan)
}

function newSnapshot(plan: Plan, ref: PeriodRef, asOf: string, balances: Record<string, number>, source: PlanSnapshot['source']): PlanSnapshot {
  const now = new Date().toISOString()
  const key = periodRefKey(ref)
  return {
    id: `plan-snap-${key}`,
    period: ref,
    asOf,
    source,
    updatedAt: now,
    accountBalances: balances,
  }
}

/** Months elapsed in the plan's calendar year (0 = January). */
export function monthsIntoPlanYear(plan: Plan, now: MonthKey = monthKey(new Date())): number {
  const start = `${plan.settings.planYear}-01` as MonthKey
  if (now < start) return 0
  const [y] = now.split('-').map(Number)
  if (y > plan.settings.planYear) return 12
  return Math.min(12, Math.max(0, Number(now.split('-')[1]) - 1))
}

export function remainingYearFlowScale(plan: Plan, now: MonthKey = monthKey(new Date())): number {
  const planYear = plan.settings.planYear
  if (Number(now.slice(0, 4)) !== planYear) return 1
  const elapsed = monthsIntoPlanYear(plan, now)
  return Math.max(0, (12 - elapsed) / 12)
}

/** Create missing year/month snapshots. Skips periods that already exist (never overwrites balances). */
export function ensurePeriodSnapshots(plan: Plan, now: Date = new Date()): boolean {
  const map = snapshotMap(plan.actuals)
  let added = false
  const cy = now.getFullYear()

  for (let year = plan.settings.planYear; year <= cy; year++) {
    const ref: PeriodRef = { kind: 'year', year }
    const key = periodRefKey(ref)
    if (!map.has(key)) {
      const snap = newSnapshot(plan, ref, `${year}-01-01`, deriveYearOpenBalances(plan, year, map), 'auto')
      plan.actuals.planSnapshots.push(snap)
      map.set(key, snap)
      added = true
    }
  }

  for (const s of plan.actuals.snapshots) {
    const mk = s.date.slice(0, 7) as MonthKey
    const [y, m] = mk.split('-').map(Number)
    const ref: PeriodRef = { kind: 'month', year: y, month: m }
    const key = periodRefKey(ref)
    if (!map.has(key)) {
      const snap = newSnapshot(plan, ref, s.date, balancesFromManualSnap(plan, s.balances), 'manual')
      plan.actuals.planSnapshots.push(snap)
      map.set(key, snap)
      added = true
    }
  }

  return added
}

/** Current left; each step right is an older period. */
export function listFinancesPeriodChips(plan: Plan, now: Date = new Date()): FinancesPeriodView[] {
  const cy = now.getFullYear()
  const years: string[] = []
  for (let y = cy; y >= plan.settings.planYear; y--) years.push(periodRefKey({ kind: 'year', year: y }))
  const months = plan.actuals.planSnapshots
    .filter((s) => s.period.kind === 'month')
    .map((s) => snapKey(s))
    .sort()
    .reverse()
  return [CURRENT_VIEW, ...years, ...months]
}

export function findPlanSnapshot(plan: Plan, view: FinancesPeriodView): PlanSnapshot | undefined {
  if (view === CURRENT_VIEW) return undefined
  return plan.actuals.planSnapshots.find((s) => snapKey(s) === view)
}

export function periodBalances(plan: Plan, view: FinancesPeriodView): Record<string, number> {
  if (view === CURRENT_VIEW) return accountBalancesRecord(plan)
  const snap = findPlanSnapshot(plan, view)
  if (!snap) return accountBalancesRecord(plan)
  const out: Record<string, number> = {}
  for (const a of plan.accounts) out[a.id] = snap.accountBalances[a.id] ?? 0
  return out
}

export function accountBalanceUsd(plan: Plan, accountId: string, balances: Record<string, number>): number {
  const a = plan.accounts.find((x) => x.id === accountId)
  if (!a) return 0
  const b = balances[accountId] ?? 0
  return toUSD(b, a.currency, plan.settings.fxCadPerUsd)
}

export function balanceDeltaUsd(plan: Plan, accountId: string, fromView: string, toView: FinancesPeriodView = CURRENT_VIEW): number {
  const from = periodBalances(plan, fromView)
  const to = periodBalances(plan, toView)
  return accountBalanceUsd(plan, accountId, to) - accountBalanceUsd(plan, accountId, from)
}

export function defaultComparePeriod(plan: Plan): string {
  return periodRefKey({ kind: 'year', year: plan.settings.planYear })
}

export function setPeriodBalance(plan: Plan, view: FinancesPeriodView, accountId: string, balance: number): void {
  if (view === CURRENT_VIEW) return
  const ref = parsePeriodRefKey(view)
  if (!ref) return
  const now = new Date().toISOString()
  let snap = findPlanSnapshot(plan, view)
  if (!snap) {
    const asOf =
      ref.kind === 'year'
        ? `${ref.year}-01-01`
        : `${ref.year}-${String(ref.month).padStart(2, '0')}-01`
    snap = newSnapshot(plan, ref, asOf, {}, 'manual')
    plan.actuals.planSnapshots.push(snap)
  }
  snap.accountBalances[accountId] = Math.max(0, balance)
  snap.source = 'manual'
  snap.updatedAt = now
}

/** Upgrade legacy `periodSnapshots` blobs into `planSnapshots`. */
export function migrateLegacyPeriodSnapshots(plan: Plan): void {
  const legacy = (plan.actuals as { periodSnapshots?: { key: string; asOf: string; balances: Record<string, number>; auto?: boolean }[] }).periodSnapshots
  if (!legacy?.length || plan.actuals.planSnapshots.length > 0) return
  const now = new Date().toISOString()
  for (const row of legacy) {
    const ref = parsePeriodRefKey(row.key)
    if (!ref) continue
    plan.actuals.planSnapshots.push({
      id: `plan-snap-${row.key}`,
      period: ref,
      asOf: row.asOf,
      source: row.auto ? 'auto' : 'manual',
      updatedAt: now,
      accountBalances: { ...row.balances },
    })
  }
}

/** @deprecated use FinancesPeriodView */
export type AccountsPeriodView = FinancesPeriodView
export const listYearPeriodViews = listFinancesPeriodChips
export const listMonthPeriodViews = (plan: Plan) =>
  plan.actuals.planSnapshots.filter((s) => s.period.kind === 'month').map((s) => snapKey(s)).sort()