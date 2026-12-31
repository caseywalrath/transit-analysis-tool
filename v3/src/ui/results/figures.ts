// The main figures of a result as its panel writes them. The panels and Search both read them here, so that they cannot differ.
import { usualWait } from '../../project/transfers.ts'
import { densityOf, SHADES, type Shade } from '../../analyses/shades.ts'
import { withSpares } from '../../engines/cost.ts'
import { CHANGES_OF_TRIP, togetherIn as commutesIn } from '../../engines/connected.ts'
import { changeText, jobsText, partOf, shareText } from '../../engines/flows.ts'
import { FIGURES, figureOf, type Profile } from '../../engines/profile.ts'
import { accessRatio, judged } from '../../engines/serviceEquity.ts'
import { DAY_NAMES, amount, dollars, feet, oneMile, percent, short, shortDollars, whole } from '../../format.ts'
import { asAnswered } from '../../project/asAnswered.ts'
import { demandPairs, isCompared } from '../../project/changes.ts'
import { GROUP_NAMES, limitText, policyOf } from '../../project/equity.ts'
import { CHANGE_NAMES, isConnections, isRidden, payOf, sideOf as flowSide, tripKinds } from '../../project/flows.ts'
import { accessDistribution, mappedAcres, togetherIn } from '../../project/geography.ts'
import { adaSides } from '../../project/ada.ts'
import type { Pay } from '../../engines/flows.ts'
import type { Figure } from '../../engines/people.ts'
import type { AdaArea, ComminglingEstimate, Connections, CostResult, Coverage, Demand, DemandResult, Equity, EquityGroup, FlowsResult, Frequencies, FrequencyResult, MicrotransitResult, ParatransitResult, PeopleFigures, Project, Result, RidershipResult, RouteCostFigures, StopsFound, Street, StreetTrips, TimesResult } from '../../project/types.ts'
import { ridersFor, ridersInAll, roughly, SCENARIOS, type RidersOfAll } from '../../ridership.ts'
import { costPerYear } from '../costWords.ts'
import type { ComparedRow } from './ComparedTable.tsx'
import { middleOf, SHARING_ROWS } from './comminglingRows.ts'
import { CASES, ZONE_ROWS } from './microtransitRows.ts'
import { casesNamed, PARATRANSIT_ROWS } from './paratransitRows.ts'
import { RATIOS, riddenBy, VERDICTS } from './resultTable.ts'

/** One value of a figure. A comparison has two, and an estimate has one for each case. */
export interface Side { /** Which of several it is. */ name?: string; value: number | null; /** Empty when it is not known. */ text: string }
export interface ResultFigure {
  id: string
  label: string
  /** What its panel says above it, where the label does not make sense alone. */
  part?: string | undefined
  sides: Side[]
  /** Writes a value of it, or the difference of two. */
  write: (value: number) => string
}
const sideOf = (write: ResultFigure['write'], value: number | null, name?: string): Side => ({ ...(name && { name }), value, text: value === null ? '' : write(value) })
const one = (id: string, label: string, write: ResultFigure['write'], value: number | null, part?: string): ResultFigure => ({ id, label, part, write, sides: [sideOf(write, value)] })
const EXISTING = 'Existing'
const two = (id: string, label: string, write: ResultFigure['write'], before: number | null, after: number | null, part?: string, names = [EXISTING, 'Proposed']): ResultFigure =>
  ({ id, label, part, write, sides: [sideOf(write, before, names[0]), sideOf(write, after, names[1])] })
/** Of one value or of a comparison. */
const either = (id: string, label: string, write: ResultFigure['write'], before: number | null | undefined, after: number | null, part?: string) => (before === undefined ? one(id, label, write, after, part) : two(id, label, write, before, after, part))

export const isKnown = ({ sides }: ResultFigure): boolean => sides.some(({ text }) => text)
/** A figure of a comparison as a row of its table. */
export const comparedRow = ({ label, sides, write }: ResultFigure, called = label): ComparedRow => ({ label: called, before: sides[0]!.value, after: sides.at(-1)!.value, text: write })
/** The figures by their ids. */
export const byId = (figures: readonly ResultFigure[]): Record<string, ResultFigure | undefined> => Object.fromEntries(figures.map((figure) => [figure.id, figure]))

const [PER_YEAR, PER_DAY] = ['Per year', 'Per day']
export function costFigures(project: Project, result: CostResult): ResultFigure[] {
  const { output } = result
  if (!output) return []
  const { before } = output
  const figure = (id: string, label: string, write: ResultFigure['write'], of: (all: RouteCostFigures) => number | null, part?: string) => either(id, label, write, before && of(before), of(output), part)
  const ridden = before ? null : riddenBy(project, result).all
  return [
    figure('cost', costPerYear(project), before ? shortDollars : dollars, ({ year }) => year.cost),
    figure('vehicles', 'Vehicles', whole, ({ vehicles }) => vehicles),
    figure('fleet', 'Fleet with spares', whole, ({ vehicles }) => withSpares(vehicles, project.study.cost.sparePercent)),
    figure('hours', 'Revenue hours', short, ({ year }) => year.hours, PER_YEAR),
    figure('trips', 'Trips', short, ({ year }) => year.trips, PER_YEAR),
    ...(ridden ? RATIOS.map(({ id, label, of, digits }) => one(id, label, (value) => `${id === 'costPerRider' ? '$' : ''}${value.toFixed(digits)}`, of(ridden))) : []),
  ]
}

/** Shares with the number of people or homes that they are. */
export const profileFigures = ({ total }: { total: Profile }): ResultFigure[] => FIGURES.flatMap(({ id, label, theme, unit }) => {
  const [found, number] = [total[id], total[`${id}Count`]?.value]
  return found && found.value !== null ? [one(id, label, (value) => `${number != null ? `${whole(number)} · ` : ''}${amount(unit, value)}`, found.value, theme)] : []
})

export const coverageFigures = ({ near, whole: all, before }: Coverage): ResultFigure[] => ([['residents', 'Residents served'], ['jobs', 'Jobs served']] as const).flatMap(([id, label]) => {
  const [value, everyone] = [near.at(-1)![id].value, all?.[id].value]
  if (value === null) return []
  return before ? [two(id, label, short, before.near.at(-1)![id].value, value)] : [one(id, label, (some) => `${whole(some)}${everyone ? ` · ${percent((some / everyone) * 100)}` : ''}`, value)]
})

export function adaFigures(output: AdaArea, names?: readonly [string, string]): ResultFigure[] {
  const { before, sqMi, gapsSqMi, counts, groups } = output
  const count = before ? short : whole
  return [
    either('sqMi', 'Square miles', oneMile, before?.sqMi, sqMi),
    ...(before?.gapsSqMi || gapsSqMi ? [either('gapsSqMi', 'Filled gaps, included', oneMile, before?.gapsSqMi, gapsSqMi)] : []),
    either('residents', 'Residents', count, before?.counts.residents.value, counts.residents.value),
    ...groups.map(({ id, value }, i) => either(id, figureOf(id).label, count, before && (before.groups[i]?.value ?? null), before || counts.residents.value !== null ? value : null)),
    either('jobs', 'Jobs', count, before?.counts.jobs.value, counts.jobs.value),
  ].filter(isKnown).map((figure) => (names && before ? { ...figure, sides: figure.sides.map((side, i) => ({ ...side, name: names[i]! })) } : figure))
}

/** Said beside a label that does not say it. */
const yearIn = ({ label, column }: { label: string; column: string }) => (/per year/i.test(column) && !/per year/i.test(label) ? PER_YEAR : undefined)
export const paratransitFigures = ({ estimate }: Pick<ParatransitResult, 'estimate'>): ResultFigure[] => (!estimate ? [] : PARATRANSIT_ROWS.map(({ id, label, column, of, text }) =>
  ({ id, label, part: yearIn({ label, column }), write: text, sides: [{ name: EXISTING, one: estimate.base }, ...casesNamed(estimate.cases)].map(({ name, one: own }) => sideOf(text, of(own), name)) })))
export const microtransitFigures = ({ estimate }: Pick<MicrotransitResult, 'estimate'>): ResultFigure[] => (!estimate ? [] : ZONE_ROWS.map(({ id, label, of, text }) =>
  ({ id, label: id === 'weekdayTrips' ? `${DAY_NAMES[estimate.total[0]?.daily?.day ?? 'weekday']} requests` : label, write: text, sides: estimate.total.map((own, i) => sideOf(text, of(own), CASES[i])) })).filter((figure) => !['weekdayTrips', 'servedCount', 'unserved', 'served'].includes(figure.id) || isKnown(figure)))
export const comminglingFigures = (estimate: ComminglingEstimate | null | undefined): ResultFigure[] => (!estimate ? [] : SHARING_ROWS.map(({ id, label, column, text }) =>
  two(id, label, text, estimate.apart[id], middleOf(estimate)[id], yearIn({ label, column }), ['Separate', 'Commingled'])))

export const partText = (part: number, all: number): string => { const share = partOf(part, all); return share === null ? '' : `${share}%` }
/** The share with a trip comes first, then each kind. Of two networks, the jobs that change follow. */
function connectionFigures(output: Connections, pay: Pay): ResultFigure[] {
  const { total: { [pay]: jobs, changed }, before, minutes } = output
  const { all, connected } = commutesIn(jobs)
  if (output.isPlain) return [{ id: 'commutes', label: 'Commutes', write: jobsText, sides: [{ value: all, text: jobsText(all) }] }]
  const share = (part: number, whole: number, name?: string): Side => ({ ...(name && { name }), value: whole > 0 ? (100 * part) / whole : null, text: partText(part, whole) })
  const write = (value: number) => `${Number(value.toPrecision(2))}%`
  const label = `Commutes within ${minutes} min by transit`
  if (!before) return [{ id: 'connected', label, write, sides: [share(connected, all)] }, ...tripKinds(output).map(({ id, label: kind, at }): ResultFigure => ({ id, label: kind, write, sides: [share(jobs[at]!, all)] }))]
  const was = commutesIn(before.total[pay])
  return [
    { id: 'connected', label, write, sides: [share(was.connected, was.all, EXISTING), share(connected, all, 'Proposed')] },
    ...CHANGES_OF_TRIP.map((id, i): ResultFigure => ({ id, label: CHANGE_NAMES[id], write: changeText, sides: [{ value: changed![pay][i]!, text: changeText(changed![pay][i]!) }] })),
  ]
}
/** With its margin of error, since another survey year can differ by that much. */
const surveyed = (id: string, label: string, figure: Figure | undefined): ResultFigure => {
  const { value, margin } = { margin: undefined, ...(figure ?? { value: null }) } as { value: number | null; margin?: number }
  const text = value === null ? '' : `${whole(value)}%${margin === undefined ? '' : ` ±${Math.max(1, Math.round(margin))}`}`
  return { id, label, write: (one) => `${whole(one)}%`, sides: [{ value, text }] }
}
/** The share with both ends in the area comes first. */
export function flowFigures(result: Pick<FlowsResult, 'inputs' | 'output'>): ResultFigure[] {
  const { output } = result
  if (!output?.years.length) return []
  const [side, pay] = [flowSide(result), payOf(result)]
  if (isConnections(output)) return connectionFigures(output, pay)
  const { [side]: { [pay]: total }, inside: { [pay]: inside }, fromHome, ownCity } = output
  const written = (id: string, label: string, write: ResultFigure['write'], value: number | null, text: string): ResultFigure => ({ id, label, write, sides: [{ value, text }] })
  return [
    written('inside', side === 'work' ? 'Residents who also work here' : 'Workers who also live here', (value) => `${value}%`, total > 0 ? (100 * inside) / total : null, shareText(inside, total)),
    written('total', side === 'work' ? 'Working residents' : 'Workers here', jobsText, total, jobsText(total)),
    // The survey asks people where they live.
    ...(side === 'work' ? [surveyed('ownCity', 'Work in own city, survey', ownCity), surveyed('fromHome', 'Work from home, survey', fromHome)] : []),
    // Of those with the other end in the region around it.
    ...(output.links && isRidden(result.inputs.lines) ? connectionFigures(output.links, pay).slice(0, 1) : []),
  ]
}

/** No case comes before the others: one that stands out would be read as the answer. */
export function riderFigures({ before, after, isFromPeers }: RidersOfAll, isNew: boolean): ResultFigure[] {
  const write = (value: number) => whole(roughly(value, isFromPeers))
  const cases = after.low === after.high ? [sideOf(whole, after.middle, 'Proposed')] : SCENARIOS.map(([id, name]) => sideOf(write, after[id], name))
  return [{ id: 'riders', label: 'Weekday riders', write, sides: [...(isNew ? [] : [sideOf(whole, before, EXISTING)]), ...cases] }]
}
function ridershipFigures(project: Project, result: RidershipResult): ResultFigure[] {
  const found = ridersFor(project, result)
  const all = ridersInAll(project, found)
  return all ? riderFigures(all, found.every(({ existing }) => existing === null)) : []
}

export const stopsFigures = ({ stops, spacing, transfers }: StopsFound): ResultFigure[] => transfers ? [
  one('places', 'Transfer places', whole, transfers.places.length), one('wait', 'Median wait', (value) => `${whole(value)} min`, usualWait(transfers)),
  one('crossings', 'Crossings without transfer', whole, transfers.crossings.length),
] : [one('stops', 'Stops', whole, stops.length), ...(spacing === null ? [] : [one('spacing', 'Median spacing', feet, spacing)])]

/** Revenue service where no trip comes at the time asked about, in one network. Of two networks, that can be on a street that has a class in the other. */
export const idleHours = ({ streets, idle, oldIdle }: Frequencies, isOld: boolean): number =>
  streets.reduce((sum, street) => sum + ((isOld ? street.oldLevel ?? street.before : street.level ?? street.every) == null ? (isOld ? street.oldTrips : street.trips)?.hours ?? 0 : 0), (isOld ? oldIdle : idle)?.hours ?? 0)
/** All of the classes together, with what runs where no trip comes at the time asked about. */
export function serviceFigures(result: FrequencyResult, { streets, idle, oldIdle }: Frequencies): ResultFigure[] {
  if (!idle) return []
  const sum = (of: (street: Street) => StreetTrips | undefined, other: StreetTrips | undefined, id: keyof StreetTrips) => streets.reduce((all, street) => all + (of(street)?.[id] ?? 0), other?.[id] ?? 0)
  const now = (id: keyof StreetTrips) => sum(({ trips }) => trips, idle, id)
  // A comparison is of hours alone.
  return isCompared(result)
    ? [two('hours', 'Revenue hours', (value) => value.toFixed(value < 100 ? 1 : 0), sum(({ oldTrips }) => oldTrips, oldIdle, 'hours'), now('hours'), PER_DAY)]
    : [one('hours', 'Revenue hours', whole, now('hours'), PER_DAY), one('miles', 'Revenue miles', whole, now('miles'), PER_DAY)]
}

/** For each group what the policy finds, or how service near it compares when nothing changes. */
export const equityFigures = (project: Project, { everyone, groups, before }: Equity): ResultFigure[] => (Object.keys(GROUP_NAMES) as EquityGroup[]).map((group) => {
  if (!before) return one(group, GROUP_NAMES[group], (value) => value.toFixed(2), accessRatio(everyone, groups[group]), 'Ratio')
  const { limit } = policyOf(project.study)
  const text = VERDICTS[judged(everyone, groups[group]).isOver[limit.kind](limit.value) ? 'over' : 'within']
  return { id: group, label: GROUP_NAMES[group], part: limitText(limit), write: String, sides: [{ value: null, text }] }
})

/** A figure of some hexagons or areas of a demand map, or of all of them. */
export function demandText(output: Demand, of: readonly Demand['hexagons'][number][], { id, of: figure }: Required<Pick<Shade, 'id' | 'of'>>): string {
  // One of them is colored by all of it, though the boundary may cut some off.
  if (id === 'demand' && of.length === 1) return `${densityOf(of[0]!, figure).toFixed(1)} per acre`
  const sum = togetherIn(of, output.overlaps, figure)
  return id === 'demand' ? `${(of.length ? sum / mappedAcres(output, of) : 0).toFixed(1)} per acre` : whole(sum)
}
export const withoutText = ({ inputs }: Pick<DemandResult, 'inputs'>): string => (inputs.without?.under ? 'Underserved' : 'Not near transit')
type Pair = ReturnType<typeof demandPairs>[number]
export const demandChanges = (result: DemandResult, output: Demand, of: readonly Pair[]): ResultFigure[] => SHADES.flatMap(({ id, label, of: figure }) => {
  if (!figure || id === 'demand') return []
  const sum = (side: 'before' | 'after') => togetherIn<{ id: number } & PeopleFigures, PeopleFigures>(of.map((pair) => ({ id: pair.id, ...pair[side] })), (side === 'before' ? output.before : output)?.overlaps, figure)
  return [two(id, label, short, sum('before'), sum('after'), withoutText(result))]
})
function demandFigures(result: DemandResult, output: Demand): ResultFigure[] {
  if (output.before) return demandChanges(result, output, demandPairs(output))
  const part = result.inputs.without ? withoutText(result) : undefined
  return SHADES.flatMap(({ id, label, of }) => (of ? [{ id, label, part, write: whole, sides: [{ value: null, text: demandText(output, output.hexagons, { id, of }) }] }] : []))
}

export function timesFigures({ inputs: { measure }, output }: Pick<TimesResult, 'inputs' | 'output'>): ResultFigure[] {
  if (!output || measure === 'between') return []
  const isJobs = measure === 'jobs'
  if (output.before) {
    const of = ({ averages }: Pick<typeof output, 'averages'>) => averages?.find(({ id }) => id === 'residents')?.value ?? null
    return isJobs && of(output) !== null ? [two('average', 'Average jobs within reach', short, of(output.before), of(output))] : []
  }
  if (!output.hexagons.some(({ residents }) => residents > 0)) return []
  const { median } = accessDistribution(output.hexagons, isJobs, output.overlaps)
  return [{ id: 'median', label: 'Median resident', write: whole, sides: [{ value: median, text: timesText(median, isJobs) }] }]
}
export const timesText = (value: number | null, isJobs: boolean): string => (value === null ? 'Over 120 min' : isJobs ? `${whole(value)} jobs` : `${whole(value)} min`)

/** What Search lists of a result. None without an answer, and none for an analysis whose figures are each about one place. */
export function figuresOf(project: Project, asked: Result): ResultFigure[] {
  const result = asAnswered(asked)
  if (!result.output) return []
  const all = (() => {
    switch (result.kind) {
      case 'cost': return costFigures(project, result)
      case 'areaProfile': return profileFigures(result.output)
      case 'coverage': return coverageFigures(result.output)
      case 'adaArea': return adaFigures(result.output, adaSides(result))
      case 'paratransit': return paratransitFigures(result)
      case 'microtransit': return microtransitFigures(result)
      case 'commingling': return comminglingFigures(result.estimate)
      case 'flows': return flowFigures(result)
      case 'ridership': return ridershipFigures(project, result)
      case 'stops': return stopsFigures(result.output)
      case 'frequency': return serviceFigures(result, result.output)
      case 'equity': return equityFigures(project, result.output)
      case 'demand': return demandFigures(result, result.output)
      case 'times': return timesFigures(result)
      case 'reach': case 'routeReach': return []
    }
  })()
  return all.filter(isKnown)
}
