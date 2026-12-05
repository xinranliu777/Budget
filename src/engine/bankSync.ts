/** A balance as returned by our /api/balances endpoint. Transactions are never included. */
export interface RemoteBalance {
  id: string
  name: string
  currency: string
  balance: number
  org: string | null
  /** Unix seconds, when the bank reported the balance. */
  balanceDate: number | null
}

export interface BankLinkRef {
  /** Plan asset account, or null if linked to a debt or skipped. */
  accountId: string | null
  /** Plan debt (e.g. credit card); amount owed is |negative bank balance|. */
  debtId?: string | null
}

export interface LinkedAccount {
  id: string
  name: string
  currency: string
}

export interface LinkedDebt {
  id: string
  name: string
  currency: string
}

export interface MatchedBalanceResult {
  balances: Record<string, number>
  debtBalances: Record<string, number>
  notices: string[]
}

export function parseRemoteBalances(raw: unknown): { accounts: RemoteBalance[]; warnings: string[] } {
  if (typeof raw !== 'object' || raw === null) throw new Error('SimpleFIN returned something that was not an account list.')
  const body = raw as { errors?: unknown; accounts?: unknown }
  const warnings = Array.isArray(body.errors) ? body.errors.filter((e): e is string => typeof e === 'string') : []
  if (!Array.isArray(body.accounts)) throw new Error(warnings[0] ?? 'SimpleFIN returned no accounts.')
  const accounts: RemoteBalance[] = []
  for (const item of body.accounts) {
    if (typeof item !== 'object' || item === null) continue
    const a = item as Record<string, unknown>
    const balance = typeof a.balance === 'string' ? Number(a.balance) : typeof a.balance === 'number' ? a.balance : NaN
    if (typeof a.id !== 'string' || typeof a.name !== 'string' || !Number.isFinite(balance)) continue
    const org = a.org
    const orgName =
      typeof org === 'object' && org !== null
        ? stringField(org as Record<string, unknown>, 'name') ?? stringField(org as Record<string, unknown>, 'domain')
        : null
    const date = typeof a['balance-date'] === 'number' && Number.isFinite(a['balance-date']) ? a['balance-date'] : null
    accounts.push({
      id: a.id,
      name: a.name,
      currency: typeof a.currency === 'string' && a.currency ? a.currency.toUpperCase() : 'USD',
      balance,
      org: orgName,
      balanceDate: date !== null && date > 1e12 ? Math.round(date / 1000) : date,
    })
  }
  return { accounts, warnings }
}

function stringField(o: Record<string, unknown>, key: string): string | null {
  return typeof o[key] === 'string' && o[key] ? (o[key] as string) : null
}

function isSkipped(link: BankLinkRef): boolean {
  return link.accountId === null && !link.debtId
}

/** Apply SimpleFIN balances to linked plan accounts (assets ≥ 0) and debts (amount owed ≥ 0). */
export function matchedBalances(
  accounts: LinkedAccount[],
  debts: LinkedDebt[],
  links: Record<string, BankLinkRef | undefined>,
  remote: RemoteBalance[],
): MatchedBalanceResult {
  const accountGroups = new Map<string, RemoteBalance[]>()
  const debtGroups = new Map<string, RemoteBalance[]>()

  for (const r of remote) {
    const link = links[r.id]
    if (!link || isSkipped(link)) continue
    if (link.debtId) {
      const list = debtGroups.get(link.debtId) ?? []
      list.push(r)
      debtGroups.set(link.debtId, list)
      continue
    }
    if (link.accountId) {
      const list = accountGroups.get(link.accountId) ?? []
      list.push(r)
      accountGroups.set(link.accountId, list)
    }
  }

  const balances: Record<string, number> = {}
  const debtBalances: Record<string, number> = {}
  const notices: string[] = []

  for (const [accountId, group] of accountGroups) {
    const acc = accounts.find((a) => a.id === accountId)
    const names = group.map((g) => g.name).join(' and ')
    if (!acc) {
      notices.push(`${names} is linked to an account that no longer exists.`)
      continue
    }
    if (group.length > 1) {
      notices.push(`${names} both point at ${acc.name}, so neither was applied.`)
      continue
    }
    const r = group[0]
    if (r.currency !== acc.currency) {
      notices.push(`${r.name} is in ${r.currency}, but ${acc.name} is ${acc.currency}.`)
      continue
    }
    if (r.balance < 0) {
      notices.push(`${r.name} has a negative balance — link it to a debt (credit card) instead of ${acc.name}.`)
      continue
    }
    balances[acc.id] = roundMoney(r.balance)
  }

  for (const [debtId, group] of debtGroups) {
    const debt = debts.find((d) => d.id === debtId)
    const names = group.map((g) => g.name).join(' and ')
    if (!debt) {
      notices.push(`${names} is linked to a debt that no longer exists.`)
      continue
    }
    if (group.length > 1) {
      notices.push(`${names} both point at ${debt.name}, so neither was applied.`)
      continue
    }
    const r = group[0]
    if (r.currency !== debt.currency) {
      notices.push(`${r.name} is in ${r.currency}, but ${debt.name} is ${debt.currency}.`)
      continue
    }
    if (r.balance > 0) {
      debtBalances[debt.id] = 0
      notices.push(`${r.name} has a credit balance; ${debt.name} was set to $0 owed.`)
      continue
    }
    debtBalances[debt.id] = roundMoney(Math.abs(r.balance))
  }

  return { balances, debtBalances, notices }
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100
}

export function bankLinkSelectValue(link: BankLinkRef | undefined): string {
  if (link === undefined) return 'choose'
  if (link.debtId) return `debt:${link.debtId}`
  if (link.accountId) return `account:${link.accountId}`
  return 'skip'
}

export function bankLinkFromSelect(value: string): BankLinkRef | null {
  if (value === 'choose') return null
  if (value === 'skip') return { accountId: null }
  if (value.startsWith('debt:')) return { accountId: null, debtId: value.slice(5) }
  if (value.startsWith('account:')) return { accountId: value.slice(8) }
  return { accountId: null }
}