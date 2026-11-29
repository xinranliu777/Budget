import { describe, expect, it } from 'vitest'
import { createDefaultPlan } from '../model/defaults'
import { balanceDeltaUsd, ensurePeriodSnapshots, periodRefKey, periodBalances, remainingYearFlowScale } from './accountSnapshots'

describe('accountSnapshots', () => {
  it('seeds a year open snapshot for the plan year', () => {
    const plan = createDefaultPlan()
    plan.settings.planYear = 2026
    plan.accounts[0].balance = 50000
    expect(ensurePeriodSnapshots(plan, new Date('2026-11-15'))).toBe(true)
    const key = periodRefKey({ kind: 'year', year: 2026 })
    expect(plan.actuals.periodSnapshots.some((s) => s.key === key)).toBe(true)
    expect(periodBalances(plan, key)[plan.accounts[0].id]).toBe(50000)
  })

  it('computes balance delta vs year open', () => {
    const plan = createDefaultPlan()
    plan.settings.planYear = 2026
    plan.accounts[0].balance = 80000
    ensurePeriodSnapshots(plan, new Date('2026-06-01'))
    const key = periodRefKey({ kind: 'year', year: 2026 })
    plan.actuals.periodSnapshots.find((s) => s.key === key)!.balances[plan.accounts[0].id] = 50000
    expect(balanceDeltaUsd(plan, plan.accounts[0].id, key)).toBe(30000)
  })

  it('scales remaining-year flows in the current plan year', () => {
    const plan = createDefaultPlan()
    plan.settings.planYear = 2026
    expect(remainingYearFlowScale(plan, '2026-11')).toBeCloseTo(2 / 12, 5)
  })
})