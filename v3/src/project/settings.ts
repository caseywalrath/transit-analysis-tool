// The sections of Settings, in their order, and what Reset makes usual again in each. docs/adjusting.md says how to add one.
import { ASSUMPTIONS, assume, GROUPS, type AssumptionGroupId } from './assumptions.ts'
import { withCostOf } from './costing.ts'
import { defaultStudy } from './create.ts'
import { setPolicy, USUAL_POLICY } from './equity.ts'
import type { CostingPair, Study } from './types.ts'

export type SettingsId = 'near' | 'walking' | 'dayParts' | 'census' | 'cost' | 'standards' | 'equity' | 'major' | 'paratransit' | AssumptionGroupId
type Adjusted = { study: Study; costing?: CostingPair }
type Reset = (draft: Adjusted, usual: Study) => void
const resetGroup = (id: AssumptionGroupId): Reset => (draft) => {
  if (id === 'supported') delete draft.study.tenMinute
  for (const one of GROUPS[id].rows.flatMap(({ ids }) => ids)) assume(draft, one, ASSUMPTIONS[one].usual)
}
const group = (id: AssumptionGroupId) => ({ title: GROUPS[id].title, reset: resetGroup(id) })

/** Without `reset`: those start with nothing, and each part has its own way out. */
export const SETTINGS: Readonly<Record<SettingsId, { title: string; reset?: Reset }>> = {
  near: { title: 'Buffers', reset: ({ study }, { near }) => { study.near = near } },
  // Closed streets are drawn on the map.
  walking: { title: 'Walking', reset: ({ study }, { walking }) => { study.walking = { ...walking, closedStreets: study.walking.closedStreets } } },
  riding: group('riding'),
  dayParts: { title: 'Service bands', reset: ({ study }, { dayParts }) => { study.dayParts = dayParts } },
  // The forecast is a layer that someone added.
  census: { title: 'Census data', reset: ({ study }, { census }) => { study.census = census } },
  supported: group('supported'),
  elasticity: group('elasticity'),
  // What the costing tool decides stays.
  cost: { title: 'Cost', reset: ({ study, costing }, { cost }) => { study.cost = costing?.cost ? withCostOf(cost, costing.cost) : cost } },
  standards: { title: 'Standards' },
  equity: {
    title: 'Service equity',
    reset: (draft, { lowIncome }) => {
      draft.study.lowIncome = lowIncome
      setPolicy(draft, (policy) => { policy.limit = { ...USUAL_POLICY.limit } })
    },
  },
  major: { title: 'Major changes', reset: (draft) => setPolicy(draft, (policy) => { policy.major = { ...USUAL_POLICY.major } }) },
  paratransit: { title: 'Paratransit', reset: ({ study }) => { delete study.paratransit } },
  paratransitDemand: group('paratransitDemand'),
  zoneDemand: group('zoneDemand'),
  zoneVehicles: group('zoneVehicles'),
  commingling: group('commingling'),
}
export function resetSettings(draft: Adjusted, id: SettingsId): void {
  SETTINGS[id].reset?.(draft, defaultStudy())
}
/** The same whatever order it was written in. */
const written = (value: unknown) => JSON.stringify(value, (_, one: unknown) => (one && typeof one === 'object' && !Array.isArray(one) ? Object.fromEntries(Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1))) : one))
/** Whether a section has something that Reset would change. */
export function isAdjusted({ study, costing }: Adjusted, id: SettingsId): boolean {
  const draft = { study: structuredClone(study), ...(costing && { costing }) }
  resetSettings(draft, id)
  return written(draft.study) !== written(study)
}
