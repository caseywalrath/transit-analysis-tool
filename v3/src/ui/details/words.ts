// Settings in words, for where they are only read.
import { Circle, Clock, Route } from 'lucide-react'
import { routeShown, stopShown } from '../../feeds.ts'
import { assumed, ASSUMPTIONS, offText, type AssumptionGroupId, type AssumptionId, type AssumptionRow } from '../../project/assumptions.ts'
import { amountOf, kindOfMode, measureOf, nearOf, type Measure } from '../../project/near.ts'
import type { DayType, NearRule, Project, Study } from '../../project/types.ts'
import { showNumber } from '../controls/number.ts'

/** Of figures that the census publishes for tracts only, where block groups are used. */
export const TRACT_RATE = 'Rate of the tract'
/** Of what is mapped by hexagons, without a study area. */
export const AROUND = 'Entire project + 1 mi'
/** Of what is near transit, without an area that limits it. */
export const ENTIRE_NETWORK = 'Entire network'

type Census = Study['census']
export const LEVELS: { value: Census['level']; label: string }[] = [
  { value: 'blockGroup', label: 'Block groups' },
  { value: 'tract', label: 'Tracts' },
]
export const PARTIAL: { value: Census['partial']; label: string }[] = [
  { value: 'residents', label: 'Residents' },
  { value: 'land', label: 'Land area' },
  { value: 'whole', label: 'Entire area' },
]

export const HOURS: { value: Study['cost']['hours']; label: string }[] = [
  { value: 'revenue', label: 'Revenue hours' },
  { value: 'platform', label: 'Platform hours' },
]
export const DAYS: { day: DayType; label: string }[] = [
  { day: 'weekday', label: 'Weekdays' },
  { day: 'saturday', label: 'Saturdays' },
  { day: 'sunday', label: 'Sundays' },
]
/** What makes a change of a transit route a major one. */
export const RULES = [{ rule: 'miles', label: 'Route miles' }, { rule: 'hours', label: 'Revenue hours' }, { rule: 'span', label: 'Span' }] as const

export const MEASURES: { value: Measure; label: string }[] = [
  { value: 'straight', label: 'mi straight' },
  { value: 'streets', label: 'mi walking' },
  { value: 'minutes', label: 'min walking' },
]
/** The same as a choice of three icons. The number beside them has the unit. */
export const MEASURE_ICONS: { value: Measure; label: string; icon: typeof Circle; iconOnly: true }[] = [
  { value: 'straight', label: 'Straight-line miles', icon: Circle, iconOnly: true },
  { value: 'streets', label: 'Walking miles', icon: Route, iconOnly: true },
  { value: 'minutes', label: 'Walking minutes', icon: Clock, iconOnly: true },
]
/** "0.25 mi straight". */
/** How far the buffers of these places reach, each distance once. A polygon has none. `own` is what a result has instead of the project's. */
export const bufferTexts = (project: Project, ids: readonly string[], own?: NearRule): string[] => [...new Set(ids.filter((id) => project.features[id]?.type !== 'polygon').map((id) => {
  const route = routeShown(project, id)
  return ruleText(own ?? (project.features[id] ? nearOf(project, id) : project.study.near[route ? kindOfMode(route.mode) : stopShown(project, id) ? 'bus' : 'point']))
}))]
export const ruleText = (rule: NearRule): string => `${showNumber(amountOf(rule))} ${MEASURES.find(({ value }) => value === measureOf(rule))!.label}`

const said = (value: number) => showNumber(value).replace('-', '−')
/** A row in words, from its numbers as Settings has them. */
const IN_WORDS: Record<AssumptionGroupId, (numbers: string[], unit: string | undefined, id: AssumptionId) => string> = {
  riding: ([number], unit, id) => (id === 'transferTime' ? `${number} min or the walk` : `${number}${unit ? ` ${unit}` : ''} at most`),
  supported: ([homes, jobs]) => `${homes} households or ${jobs} jobs per acre`,
  elasticity: ([low, middle, high]) => `${middle} (${low} to ${high})`,
  paratransitDemand: ([low, middle, high]) => `${middle} (${low} to ${high})`,
  zoneDemand: ([low, middle, high], unit) => (middle === undefined ? `${low}${unit}` : `${middle} (${low} to ${high})`),
  zoneVehicles: ([number], unit) => `${number}${unit === '%' ? unit : unit ? ` ${unit}` : ''}`,
  commingling: ([low, middle, high], unit) => { const after = unit === '%' ? unit : unit ? ` ${unit}` : ''; return middle === undefined ? `${low}${after}` : `${middle}${after} (${low} to ${high}${after})` },
}
/** What a row is now. `instead` is for a result that takes one number for another. */
export const assumedText = (study: Pick<Study, 'assumptions'>, group: AssumptionGroupId, { ids }: AssumptionRow, instead?: Partial<Record<AssumptionId, AssumptionId>>): string =>
  offText(study, ids[0]!) ?? IN_WORDS[group](ids.map((one) => said(assumed(study, instead?.[one] ?? one))), ASSUMPTIONS[ids[0]!].unit, ids[0]!)
