import type { TaxTables } from '../../engine/tax/tables'
import { deferralLimit, hsaLimit } from '../../engine/payroll'
import type { PayBenefitFieldId } from '../../model/types'
import { formatCurrency } from '../format'

export interface BenefitLimits {
  year: number
  k401Deferral: number
  dc415c: number
  hsaSelf: number
  hsaFamily: number
  ira: number
}

export function benefitLimitsForYear(t: TaxTables, age: number, iraCatchUp: boolean): BenefitLimits {
  return {
    year: t.year,
    k401Deferral: deferralLimit(t, age),
    dc415c: t.limits.dc415c,
    hsaSelf: hsaLimit(t, 'self', age),
    hsaFamily: hsaLimit(t, 'family', age),
    ira: t.limits.ira + (iraCatchUp ? t.limits.iraCatchUp : 0),
  }
}

const money = (n: number) => formatCurrency(n, 'USD')

export const PAY_BENEFIT_LABEL: Record<PayBenefitFieldId, string> = {
  k401_traditional: '401(k) traditional',
  k401_roth: '401(k) Roth',
  k401_after_tax: '401(k) after-tax',
  employer_match: 'Employer match',
  hsa: 'HSA',
  pre_tax_premiums: 'Pre-tax premiums',
}

export interface BenefitGuide {
  title: string
  paragraphs: string[]
}

export function payBenefitGuide(id: PayBenefitFieldId, limits: BenefitLimits): BenefitGuide {
  const y = limits.year
  switch (id) {
    case 'k401_traditional':
      return {
        title: '401(k) traditional deferrals',
        paragraphs: [
          `Contributions come out of paycheck before federal, state, and city income tax. They still count toward FICA (Social Security and Medicare) on most plans.`,
          `Employee deferrals (traditional + Roth combined) are capped at ${money(limits.k401Deferral)} for ${y}. Catch-up limits apply at 50+ (and a higher band at 60–63). Traditional deferrals reduce taxable wages now; withdrawals in retirement are taxed as ordinary income.`,
          `Employer match dollars do not count toward the employee deferral cap, but they do count toward the overall plan limit (§415(c), ${money(limits.dc415c)} in ${y}).`,
        ],
      }
    case 'k401_roth':
      return {
        title: '401(k) Roth deferrals',
        paragraphs: [
          `Roth deferrals are taken from paycheck after income tax. The account grows tax-free, and qualified withdrawals in retirement are not taxed again.`,
          `Roth and traditional employee deferrals share one combined limit of ${money(limits.k401Deferral)} for ${y}.`,
          `Roth 401(k) has no income phase-out (unlike Roth IRA). This model sends Roth deferrals plus any after-tax 401(k) into your Roth 401(k) balance row.`,
        ],
      }
    case 'k401_after_tax':
      return {
        title: 'After-tax 401(k)',
        paragraphs: [
          `After-tax contributions are optional dollars above the pre-tax/Roth deferral limit. Not every employer plan allows them.`,
          `Total plan additions (your deferrals, employer match, and after-tax) cannot exceed ${money(limits.dc415c)} per year (IRC §415(c) limit for ${y}).`,
          `The “mega backdoor Roth” strategy: contribute after-tax, then roll or convert those dollars into Roth (in-plan conversion or in-service rollover). Tandem routes after-tax flows into the same Roth 401(k) bucket as Roth deferrals.`,
        ],
      }
    case 'employer_match':
      return {
        title: 'Employer 401(k) match',
        paragraphs: [
          `Many employers match a percentage of what you defer, but only up to a cap (e.g. 100% of deferrals up to 6% of salary). Enter your plan’s formula here.`,
          `Match is usually calculated on pre-tax and Roth deferrals, not after-tax.`,
          `Employer money is typically 100% vested on a schedule defined by your plan; we treat the full match as yours for projections.`,
        ],
      }
    case 'hsa':
      return {
        title: 'Health savings account (HSA)',
        paragraphs: [
          `An HSA requires a qualifying high-deductible health plan (HDHP). Contributions are pre-tax for federal income tax; growth and qualified medical withdrawals are tax-free.`,
          `${y} contribution limits (employee + employer combined): ${money(limits.hsaSelf)} for self-only coverage, ${money(limits.hsaFamily)} for family. A $1,000 catch-up applies at 55+. Employer contributions count toward the same cap.`,
          `Unlike FSAs, HSAs roll over year to year and can be invested. After 65, non-medical withdrawals are taxed like a traditional IRA (no penalty).`,
        ],
      }
    case 'pre_tax_premiums':
      return {
        title: 'Pre-tax payroll deductions',
        paragraphs: [
          `Health, dental, vision, and similar premiums withheld from pay before income tax reduce taxable wages (Section 125 cafeteria / premium-only plans).`,
          `Enter the monthly amount taken from paycheck—not what you pay after tax elsewhere.`,
          `HSA payroll deferrals are modeled separately; don't double-count them here.`,
        ],
      }
  }
}

export function iraGuide(limits: BenefitLimits, directRoth: boolean): BenefitGuide {
  return {
    title: 'IRA contributions',
    paragraphs: [
      `The annual IRA limit for ${limits.year} is ${money(limits.ira)} (with catch-up at 50+). Traditional IRAs may be deductible depending on income and workplace plan coverage; Roth IRAs have income phase-outs.`,
      directRoth
        ? `At this income, a direct Roth IRA contribution is allowed in the model.`
        : `At this income, direct Roth IRA contributions are reduced or blocked—many people use the backdoor Roth (nondeductible traditional IRA, then convert). Tandem still applies your entered amount to savings routing.`,
      `Payroll 401(k) and IRA are separate buckets. IRA money here is funded from monthly savings after the paycheck flows.`,
    ],
  }
}