// Which periods an area profile over time shows, and its figures in them. The map, the timeline, the panel, tables and exports all come here.
import { differenceOf, SPAN, type Difference } from '../engines/overTime.ts'
import { ringOf } from '../engines/hexagons.ts'
import { figureOf, SHADED_BY, type Amount } from '../engines/profile.ts'
import type { AreaProfile, AreaProfileResult, OverTime, Parts } from './types.ts'

/** Five years of a survey, or one year of jobs. `at` is its place in the answer. */
export interface Period { at: number; from: number; to: number; label: string }
export interface PeriodsShown {
  /** Those with this figure, from the first. */
  all: readonly Period[]
  /** Places in `all`. With one period, `from` is the first. */
  from: number
  to: number
  isChange: boolean
}

/** Percentages alone can be mapped: a hexagon is small, and how many of a few people are few says little. */
export const figureShown = (shade: string): string => shade.replace(/Count$/, '')
export const isWorked = (id: string): boolean => ['jobs', 'jobDensity', 'daily', 'dailyCount'].includes(id)
export const periodText = ({ from, to }: Pick<Period, 'from' | 'to'>): string => (from === to ? String(to) : `${from}–${String(to).slice(2)}`)
/** The whole area in a period. */
export const totalIn = (over: OverTime, id: string, { at }: Pick<Period, 'at'>): Amount => (isWorked(id) ? 'years' in over.jobs ? over.jobs.totals[at]?.[id] : undefined : over.totals[at]?.[id]) ?? { value: null }
export function periodsOf(over: OverTime, id: string): Period[] {
  const every = isWorked(id) ? ('years' in over.jobs ? over.jobs.years : []).map((year, at) => ({ at, from: year, to: year })) : over.periods.map((year, at) => ({ at, from: year - SPAN + 1, to: year }))
  return every.filter((one) => totalIn(over, id, one).value !== null).map((one) => ({ ...one, label: periodText(one) }))
}
/** Null where the figure has none. */
export function periodsShown({ period = {}, shade }: Pick<AreaProfileResult, 'period' | 'shade'>, over: OverTime, id = figureShown(shade)): PeriodsShown | null {
  const all = periodsOf(over, id)
  if (!all.length) return null
  const last = all.length - 1
  const placeOf = (year: number) => { const at = all.findIndex(({ to }) => year <= to); return at < 0 ? last : at }
  const isChange = !!period.change && last > 0
  let [from, to] = [period.from === undefined ? 0 : placeOf(period.from), period.to === undefined ? last : placeOf(period.to)]
  if (!isChange) return { all, from: 0, to, isChange }
  if (from >= to) [from, to] = to ? [to - 1, to] : [0, 1]
  return { all, from, to, isChange }
}
/** Puts the timeline somewhere else. The ends are only kept where they are not those of all periods, so that they stay there when a period is added. */
export function showPeriods(result: AreaProfileResult, { all, from, to, isChange }: PeriodsShown): void {
  const period = { ...(isChange && { change: true as const }), ...(from > 0 && { from: all[from]!.from }), ...(to < all.length - 1 && { to: all[to]!.to }) }
  if (Object.keys(period).length) result.period = period
  else delete result.period
}
export const changeIn = (over: OverTime, id: string, before: Period, after: Period): Difference | null => differenceOf(totalIn(over, id, before), totalIn(over, id, after), isWorked(id))
/** "2010–14 to 2020–24". */
export const shownText = ({ all, from, to, isChange }: PeriodsShown): string => (isChange ? `${all[from]!.label} to ${all[to]!.label}` : all[to]!.label)

type Hexagon = OverTime['hexagons'][number]
export const partsOfHexagon = ({ grid, cellAcres }: OverTime, { id, cut }: Hexagon): Parts => cut ?? [[ringOf(grid, id, cellAcres)]]
/** What the map colors for a figure: densities in place of the three totals. */
export const mappedAs = (id: string): string => SHADED_BY[id] ?? id
export function valueIn(over: OverTime, { survey, jobs }: Hexagon, id: string, { at }: Pick<Period, 'at'>): Amount {
  const mapped = mappedAs(id)
  if (isWorked(id)) return { value: jobs[over.worked.indexOf(mapped)]?.[at] ?? null }
  const place = 2 * over.surveyed.indexOf(mapped)
  const [value = null, margin = null] = place < 0 ? [] : survey[at]?.slice(place, place + 2) ?? []
  return { value, ...(margin !== null && { margin }) }
}
/** Its name on the map. */
export const mappedName = (id: string): string => (mappedAs(id) === id ? figureOf(id).label : `${figureOf(id).label} per sq mi`)
/** The answer of one over time. */
export const overOf = ({ output }: { output: AreaProfile | null }): OverTime | null => output?.over ?? null
