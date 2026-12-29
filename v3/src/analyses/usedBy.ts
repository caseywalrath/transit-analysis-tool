// Which sections of Settings change the result of each analysis. test/adjusting.test.ts finds it out by changing each of them.
import { GROUPS, type AssumptionGroupId } from '../project/assumptions.ts'
import type { SettingsId } from '../project/settings.ts'
import type { AnalysisKind } from '../project/types.ts'
import { ANALYSES } from './index.ts'

const PEOPLE = ['near', 'walking', 'dayParts', 'census'] as const
export const USES: Readonly<Record<AnalysisKind, readonly SettingsId[]>> = {
  areaProfile: ['near', 'walking', 'census'],
  coverage: PEOPLE,
  equity: [...PEOPLE, 'cost', 'equity', 'major'],
  reach: ['walking', 'riding', 'census'],
  routeReach: [...PEOPLE, 'supported', 'cost'],
  times: ['walking', 'riding', 'census'],
  demand: [...PEOPLE, 'supported'],
  flows: ['walking', 'riding', 'census'],
  ridership: [...PEOPLE, 'elasticity', 'cost'],
  frequency: ['dayParts', 'cost'],
  cost: ['dayParts', 'cost'],
  stops: ['walking', 'riding', 'dayParts'],
  adaArea: ['dayParts', 'census', 'paratransit', 'paratransitDemand'],
  paratransit: ['dayParts', 'census', 'paratransit', 'paratransitDemand'],
  microtransit: ['census', 'cost', 'zoneDemand', 'zoneVehicles'],
  commingling: ['dayParts', 'census', 'cost', 'paratransit', 'zoneDemand', 'zoneVehicles', 'commingling'],
}
const KINDS = Object.keys(USES) as AnalysisKind[]

/** The analyses that go by a section, or by the row of it with this label. */
export function usersOf(id: SettingsId, label?: string): AnalysisKind[] {
  const group = GROUPS[id as AssumptionGroupId]
  const row = group?.rows.find((one) => one.label === label)
  return KINDS.filter((kind) => USES[kind].includes(id) && (!row || group.in.includes(kind) || !!row.also?.includes(kind)))
}
const listed = (names: readonly string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)
/** Said the shorter way: by naming those that do, or those that do not. */
export function usedBySaid(id: SettingsId, label?: string): string {
  // Views of one analysis have one name.
  const names = (kinds: readonly AnalysisKind[]) => [...new Set(kinds.map((kind) => ANALYSES[kind].name))]
  const users = names(usersOf(id, label))
  const others = names(KINDS).filter((name) => !users.includes(name))
  if (!users.length) return ''
  return others.length < users.length && others.length < 7 ? `Used by every analysis except ${listed(others)}.` : `Used by ${listed(users)}.`
}
