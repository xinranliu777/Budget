import { ChevronDown, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Person, PayBenefitFieldId, PersonId } from '../../../model/types'
import type { PersonResult } from '../../../engine/payroll'
import { getTables } from '../../../engine/tax/tables'
import { usePlanStore } from '../../../store/planStore'
import { usePlan, usePlanResult } from '../../../store/selectors'
import { Card, StatRow } from '../../components/Card'
import { EditableNumber, EditableText, Field, MoneyField, NumberField, Segmented, Switch } from '../../components/inputs'
import { HelpTip } from '../../components/overlays'
import { benefitLimitsForYear, iraGuide, PAY_BENEFIT_LABEL, payBenefitGuide } from '../../guidance/benefits'
import { cn } from '../../cn'
import { formatCurrency, formatPct, useMoney } from '../../format'

export function PaySection() {
  const plan = usePlan()
  const r = usePlanResult()
  const { money } = useMoney()
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {plan.people.map((person) => {
        const pr = r.people[person.id]
        const gross = pr.grossIncome
        const tax = pr.taxes.wageTotal + pr.taxes.rsuTax + pr.taxes.rentalTax
        return (
          <div key={person.id} className="space-y-5">
            <CompensationCard person={person} result={pr} />
            <BenefitsCard person={person} result={pr} />
            <Card title="Result">
              <StatRow label="Take-home" value={`${money(pr.takeHomeMonthly)}/mo`} />
              <StatRow label="Taxes" value={`${money(tax)}/yr`} hint={gross > 0 ? `${formatPct((tax / gross) * 100, 1)} effective` : undefined} />
              <StatRow label="Marginal rate" value={formatPct(pr.marginalRate * 100, 0)} />
            </Card>
          </div>
        )
      })}
    </div>
  )
}

function usePersonUpdate(id: PersonId) {
  const update = usePlanStore((s) => s.update)
  return (fn: (p: Person) => void) =>
    update((d) => {
      const p = d.people.find((x) => x.id === id)
      if (p) fn(p)
    })
}

function BenefitLabel({ id, limits }: { id: PayBenefitFieldId; limits: ReturnType<typeof benefitLimitsForYear> }) {
  const guide = payBenefitGuide(id, limits)
  return (
    <span className="inline-flex items-center gap-1.5">
      {PAY_BENEFIT_LABEL[id]}
      <HelpTip title={guide.title}>
        {guide.paragraphs.map((p) => (
          <p key={p.slice(0, 24)}>{p}</p>
        ))}
      </HelpTip>
    </span>
  )
}

function DismissibleRow({
  fieldId,
  onHide,
  children,
  className,
}: {
  fieldId: PayBenefitFieldId
  onHide: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('group relative', className)}>
      {children}
      <button
        type="button"
        title={`Hide ${PAY_BENEFIT_LABEL[fieldId]}`}
        aria-label={`Hide ${PAY_BENEFIT_LABEL[fieldId]}`}
        onClick={onHide}
        className="absolute top-2 right-0 rounded-lg p-1 text-faint opacity-0 transition-all group-hover:opacity-100 hover:bg-surface-2 hover:text-muted"
      >
        <X size={14} />
      </button>
    </div>
  )
}

function HiddenBenefitsTray({ ids, onRestore }: { ids: PayBenefitFieldId[]; onRestore: (id: PayBenefitFieldId) => void }) {
  const [open, setOpen] = useState(false)
  if (ids.length === 0) return null
  return (
    <div className="mt-2 rounded-xl border border-dashed border-line bg-surface/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-muted transition-colors hover:text-ink"
      >
        <span>
          {ids.length} hidden {ids.length === 1 ? 'field' : 'fields'} · click to {open ? 'collapse' : 'restore'}
        </span>
        <ChevronDown size={14} className={cn('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="space-y-1 border-t border-line px-2 py-2">
          {ids.map((id) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onRestore(id)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <span>{PAY_BENEFIT_LABEL[id]}</span>
                <span className="text-xs text-accent">Show</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function CompensationCard({ person, result }: { person: Person; result: PersonResult }) {
  const set = usePersonUpdate(person.id)
  const i = person.income
  return (
    <Card title={<EditableText value={person.name} onChange={(v) => set((p) => void (p.name = v))} className="-ml-2 font-medium text-ink" />} subtitle={`Compensation · age ${result.age} in ${person.birthYear + result.age}`}>
      <MoneyField label="Base salary" value={i.baseSalary} onChange={(v) => set((p) => void (p.income.baseSalary = v))} suffix="/yr" step={1000} />
      <NumberField label="Target bonus" hint={formatCurrency(result.bonus, 'USD') + ' a year'} value={i.bonusPct} onChange={(v) => set((p) => void (p.income.bonusPct = v))} suffix="%" min={0} max={200} />
      <Field label="Bonus goes to savings" hint={i.bonusToSavings ? 'Invested when paid, not spent monthly' : 'Spread across the monthly budget'}>
        <Switch checked={i.bonusToSavings} onChange={(v) => set((p) => void (p.income.bonusToSavings = v))} label="Bonus goes to savings" />
      </Field>
      <MoneyField label="RSU vesting" hint="Taxed as wages; net shares are kept" value={i.rsuAnnualVest} onChange={(v) => set((p) => void (p.income.rsuAnnualVest = v))} suffix="/yr" step={1000} />
      <NumberField label="ESPP contribution" hint="% of base salary" value={i.esppContribPct} onChange={(v) => set((p) => void (p.income.esppContribPct = v))} suffix="%" min={0} max={15} />
      {i.esppContribPct > 0 && <NumberField label="ESPP discount" value={i.esppDiscountPct} onChange={(v) => set((p) => void (p.income.esppDiscountPct = v))} suffix="%" min={0} max={15} />}
      <MoneyField label="Other taxable income" hint="Interest, side income" value={i.otherTaxableIncome} onChange={(v) => set((p) => void (p.income.otherTaxableIncome = v))} suffix="/yr" />
      <NumberField label="Birth year" value={person.birthYear} onChange={(v) => set((p) => void (p.birthYear = v))} min={1940} max={2010} grouping={false} />
    </Card>
  )
}

function BenefitsCard({ person, result }: { person: Person; result: PersonResult }) {
  const plan = usePlan()
  const set = usePersonUpdate(person.id)
  const { money } = useMoney()
  const pay = person.payroll
  const c = result.contributions
  const tables = getTables(plan.settings.planYear, plan.assumptions.inflationPct)
  const limits = benefitLimitsForYear(tables, result.age, result.age >= 50)
  const hidden = new Set(person.hiddenPayrollFields)
  const isVisible = (id: PayBenefitFieldId) => !hidden.has(id)
  const hide = (id: PayBenefitFieldId) => set((p) => {
    if (!p.hiddenPayrollFields.includes(id)) p.hiddenPayrollFields = [...p.hiddenPayrollFields, id]
  })
  const restore = (id: PayBenefitFieldId) => set((p) => {
    p.hiddenPayrollFields = p.hiddenPayrollFields.filter((x) => x !== id)
  })
  const hiddenIds = person.hiddenPayrollFields.filter((id) => PAY_BENEFIT_LABEL[id])

  const deferralHint = `${money(c.k401Trad + c.k401Roth)}/yr combined · ${money(limits.k401Deferral)} ${limits.year} cap`

  return (
    <Card title="Retirement & benefits" subtitle={`${limits.year} IRS limits · taken from each paycheck`}>
      {isVisible('k401_traditional') && (
        <DismissibleRow fieldId="k401_traditional" onHide={() => hide('k401_traditional')}>
          <NumberField
            label={<BenefitLabel id="k401_traditional" limits={limits} />}
            hint={`${money(c.k401Trad)}/yr · pre-tax · ${money(limits.k401Deferral)} employee deferral limit`}
            value={pay.k401TraditionalPct}
            onChange={(v) => set((p) => void (p.payroll.k401TraditionalPct = v))}
            suffix="%"
            min={0}
            max={100}
          />
        </DismissibleRow>
      )}
      {isVisible('k401_roth') && (
        <DismissibleRow fieldId="k401_roth" onHide={() => hide('k401_roth')}>
          <NumberField
            label={<BenefitLabel id="k401_roth" limits={limits} />}
            hint={`${money(c.k401Roth)}/yr · after-tax, grows tax-free · shares ${money(limits.k401Deferral)} cap with traditional`}
            value={pay.k401RothPct}
            onChange={(v) => set((p) => void (p.payroll.k401RothPct = v))}
            suffix="%"
            min={0}
            max={100}
          />
        </DismissibleRow>
      )}
      {isVisible('k401_after_tax') && (
        <DismissibleRow fieldId="k401_after_tax" onHide={() => hide('k401_after_tax')}>
          <NumberField
            label={<BenefitLabel id="k401_after_tax" limits={limits} />}
            hint={`${money(c.k401AfterTax)}/yr · room in ${money(limits.dc415c)} total plan limit after deferrals & match`}
            value={pay.k401AfterTaxPct}
            onChange={(v) => set((p) => void (p.payroll.k401AfterTaxPct = v))}
            suffix="%"
            min={0}
            max={100}
          />
        </DismissibleRow>
      )}
      {(isVisible('k401_traditional') || isVisible('k401_roth')) && (
        <p className="-mt-1 mb-1 px-0 text-[11px] text-faint">{deferralHint}</p>
      )}
      {isVisible('employer_match') && (
        <DismissibleRow fieldId="employer_match" onHide={() => hide('employer_match')}>
          <Field label={<BenefitLabel id="employer_match" limits={limits} />} hint={c.match > 0 ? `${money(c.match)}/yr from your employer` : 'Matched % of what you defer'}>
            <span className="flex items-center gap-1 text-sm text-muted">
              <EditableNumber value={pay.matchPct} onChange={(v) => set((p) => void (p.payroll.matchPct = v))} suffix="%" min={0} max={200} ariaLabel="Match rate" />
              up to
              <EditableNumber value={pay.matchUpToPct} onChange={(v) => set((p) => void (p.payroll.matchUpToPct = v))} suffix="%" min={0} max={100} ariaLabel="Match limit" />
            </span>
          </Field>
        </DismissibleRow>
      )}
      {isVisible('hsa') && (
        <DismissibleRow fieldId="hsa" onHide={() => hide('hsa')}>
          <Field
            label={<BenefitLabel id="hsa" limits={limits} />}
            hint={`HDHP required · ${money(limits.hsaSelf)} self / ${money(limits.hsaFamily)} family (${limits.year})`}
          >
            <Segmented
              size="sm"
              value={pay.hsaCoverage}
              onChange={(v) => set((p) => void (p.payroll.hsaCoverage = v))}
              options={[
                { value: 'none', label: 'None' },
                { value: 'self', label: 'Self' },
                { value: 'family', label: 'Family' },
              ]}
            />
          </Field>
          {pay.hsaCoverage !== 'none' && (
            <>
              <MoneyField
                label="HSA contribution"
                hint={`You · counts toward ${money(pay.hsaCoverage === 'family' ? limits.hsaFamily : limits.hsaSelf)} cap`}
                value={pay.hsaAnnual}
                onChange={(v) => set((p) => void (p.payroll.hsaAnnual = v))}
                suffix="/yr"
              />
              <MoneyField label="Employer HSA" hint="Counts toward the same annual limit" value={pay.hsaEmployerAnnual} onChange={(v) => set((p) => void (p.payroll.hsaEmployerAnnual = v))} suffix="/yr" />
            </>
          )}
        </DismissibleRow>
      )}
      {isVisible('pre_tax_premiums') && (
        <DismissibleRow fieldId="pre_tax_premiums" onHide={() => hide('pre_tax_premiums')}>
          <MoneyField
            label={<BenefitLabel id="pre_tax_premiums" limits={limits} />}
            hint="Health, dental, vision"
            value={pay.preTaxPremiumsMonthly}
            onChange={(v) => set((p) => void (p.payroll.preTaxPremiumsMonthly = v))}
            suffix="/mo"
            step={10}
          />
        </DismissibleRow>
      )}
      <div className="border-t border-line pt-3">
        <MoneyField
          label={
            <span className="inline-flex items-center gap-1.5">
              Yearly IRA contribution
              <HelpTip title={iraGuide(limits, result.rothIraAllowedDirect).title}>
                {iraGuide(limits, result.rothIraAllowedDirect).paragraphs.map((p) => (
                  <p key={p.slice(0, 24)}>{p}</p>
                ))}
              </HelpTip>
            </span>
          }
          hint={
            result.rothIraAllowedDirect
              ? `Direct Roth allowed · ${money(limits.ira)} ${limits.year} limit`
              : `Backdoor Roth at this income · max ${money(result.iraLimit)}`
          }
          value={person.ira.annualContribution}
          onChange={(v) => set((p) => void (p.ira.annualContribution = v))}
          max={result.iraLimit}
          step={500}
        />
        <Field label="IRA type">
          <Segmented
            size="sm"
            value={person.ira.kind}
            onChange={(v) => set((p) => void (p.ira.kind = v))}
            options={[
              { value: 'roth', label: 'Roth' },
              { value: 'traditional', label: 'Traditional' },
            ]}
          />
        </Field>
      </div>
      <HiddenBenefitsTray ids={hiddenIds} onRestore={restore} />
      {result.caps.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {result.caps.map((cap) => (
            <div key={cap} className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
              {cap}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}