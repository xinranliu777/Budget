import { create } from 'zustand'
import { CURRENT_VIEW, type FinancesPeriodView } from '../engine/accountSnapshots'
import type { PageId, Scope, SetupSection, SetupTab } from '../model/types'

export const PAGES: PageId[] = ['home', 'budgeting', 'setup']
export const GOALS_SECTIONS: SetupSection[] = ['goal', 'assumptions', 'pay']
export const FINANCES_SECTIONS: SetupSection[] = ['accounts', 'condo', 'budget']
export const SECTIONS: SetupSection[] = [...GOALS_SECTIONS, ...FINANCES_SECTIONS]

function tabForSection(section: SetupSection | null): SetupTab {
  if (section && FINANCES_SECTIONS.includes(section)) return 'finances'
  return 'goals'
}

export interface Route {
  page: PageId
  section: SetupSection | null
}

export interface UiState extends Route {
  scope: Scope
  balancesOpen: boolean
  setupTab: SetupTab
  financesPeriod: FinancesPeriodView
  setBalancesOpen: (open: boolean) => void
  setScope: (scope: Scope) => void
  setSetupTab: (tab: SetupTab) => void
  setFinancesPeriod: (view: FinancesPeriodView) => void
  setPage: (page: PageId, section?: SetupSection | null) => void
}

export function routeFromHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/')
  const rawPage = parts[0] === 'months' ? 'budgeting' : parts[0]
  const id = rawPage as PageId
  const page = PAGES.includes(id) ? id : 'home'
  const sub = parts[1] as SetupSection | undefined
  return { page, section: page === 'setup' && sub && SECTIONS.includes(sub) ? sub : null }
}

const initialRoute = typeof location === 'undefined' ? { page: 'home' as const, section: null } : routeFromHash(location.hash)

export const useUiStore = create<UiState>()((set, get) => ({
  scope: 'household',
  balancesOpen: false,
  setupTab: tabForSection(initialRoute.section),
  financesPeriod: CURRENT_VIEW,
  ...initialRoute,
  setBalancesOpen: (balancesOpen) => set({ balancesOpen }),
  setScope: (scope) => set({ scope }),
  setSetupTab: (setupTab) => set({ setupTab }),
  setFinancesPeriod: (financesPeriod) => set({ financesPeriod }),
  setPage: (page, section = null) => {
    const setupTab = page === 'setup' ? tabForSection(section) : get().setupTab
    set({ page, section, setupTab })
    const hash = `#/${page}${section ? `/${section}` : ''}`
    if (typeof location !== 'undefined' && location.hash !== hash) location.hash = hash
  },
}))