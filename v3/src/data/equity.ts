// Who bears a change: the trips of a week near every census block, in one network or before and after. Runs in the worker.
import { DAY_TYPES, DAYS_A_WEEK } from '../engines/schedule.ts'
import { byBoarding, waysIn, type Way } from '../engines/gtfs/copy.ts'
import type { Feed } from '../engines/gtfs/feed.ts'
import { field } from '../engines/gtfs/csv.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { hasCoords } from '../engines/gtfs/trips.ts'
import { rounded } from '../engines/clip.ts'
import { blocksInside, type Block } from '../engines/people.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import { sumsOf, type EquitySums } from '../engines/serviceEquity.ts'
import { streetMiles } from '../engines/sharedStreets.ts'
import { joined, type Around, type Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { GeographyAsked } from '../project/geography.ts'
import { modeOfType } from '../project/modes.ts'
import { kindOfMode } from '../project/near.ts'
import { routeKey, stopKey } from '../project/routes.ts'
import type { Equity, EquityGroup, Id, LngLat, Parts, RouteKey, RouteRuns, Study } from '../project/types.ts'
import { comparing, tidyNumber as tidy } from './answering.ts'
import { blocksNear } from './census.ts'
import { networkCost, type CostQuestion } from './costs.ts'
import { hexagonsOf } from './demand.ts'
import { groupedByArea, reporting } from './geography.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { areasAround, piecesOf, type Tools } from './near.ts'
import { boxOf } from './squares.ts'
import { aroundStops, openParts, type StopNears } from './transit.ts'

/** Trips of a week that pass the same places. Where they end is none of them. */
export interface WeekRun { trips: number; places: string[] }
export interface DrawnRuns { id: Id; runs: WeekRun[]; paths: LngLat[][]; /** Hours from the start of the first trip to the end of the last on a weekday. */ span: number | null; from?: number }
export interface EquityQuestion {
  drawn: DrawnRuns[]
  /** What is near each place that drawn transit routes pass. */
  places: Record<string, Around>
  near: StopNears
  ways: Ways
  /** The same transit routes, for their revenue hours, and those in feeds. */
  cost: CostQuestion
  lowIncome: Study['lowIncome']
  census: CensusAsked
  /** Otherwise the map is of hexagons. */
  geography?: GeographyAsked
}

/** The trips a week of a way, by the stops where nobody can get on. */
function boardings(feed: Feed, { stopIds, days }: Way): { stopIds: string[]; trips: number; closed: ReadonlySet<string> | undefined }[] {
  const found = new Map<string, { trips: number; closed: ReadonlySet<string> | undefined }>()
  for (const day of DAY_TYPES) for (const { trips, closed } of byBoarding(feed, days[day])) {
    const key = [...closed ?? []].join('\u0001')
    found.set(key, { closed, trips: (found.get(key)?.trips ?? 0) + trips.length * DAYS_A_WEEK[day] })
  }
  return [...found.values()].map((one) => ({ stopIds, ...one }))
}

interface Served { pieces: Parts; trips: Map<string, number>; boxes: Box[]; routes: Record<RouteKey, RouteRuns>; streetsFrom: Equity['streetsFrom']; far: Id[] }
async function served({ drawn, places, near, ways, cost }: EquityQuestion, pause: Tools['pause']): Promise<Served | null> {
  const arounds = new Map(Object.entries(places))
  const runs = drawn.flatMap((route) => route.runs)
  const known: Record<RouteKey, Pick<RouteRuns, 'miles' | 'span' | 'from'>> = Object.fromEntries(drawn.map(({ id, paths, span, from }) => [id, { miles: streetMiles(paths), span, ...(from !== undefined && { from }) }]))
  for (const { layerId, feed, dates, routeIds } of await openParts(cost.feeds, pause)) for (const id of routeIds) {
    await pause()
    const kind = kindOfMode(modeOfType(field(feed.routes.get(id)!, 'route_type'))) === 'rail' ? 'rail' : 'bus'
    const own = waysIn(feed, id, dates).flat()
    for (const { stopIds, trips, closed } of own.flatMap((way) => boardings(feed, way))) {
      const passed = [...new Set(stopIds.slice(0, -1))].filter((stop) => !closed?.has(stop) && hasCoords(feed.stops.get(stop)))
      for (const stop of passed) {
        const place = `${kind} ${stopKey(layerId, stop)}`
        const { lon, lat } = feed.stops.get(stop)!
        if (!arounds.has(place)) arounds.set(place, aroundStops([{ id: stopKey(layerId, stop), at: [lon!, lat!] }], near[kind]))
      }
      runs.push({ trips, places: passed.map((stop) => `${kind} ${stopKey(layerId, stop)}`) })
    }
    const weekday = own.flatMap(({ days }) => days.weekday)
    const [first, last] = [weekday.reduce((least, { start }) => Math.min(least, start), Infinity), weekday.reduce((most, { end }) => Math.max(most, end), -Infinity)]
    known[routeKey(layerId, id)] = { miles: streetMiles(own.map((way) => wayPath(feed, way))), ...(weekday.length ? { span: (last - first) / 3600, from: first / 3600 } : { span: null }) }
  }
  // Places that the same trips pass are measured as one, as along streets each takes a while.
  const passing = new Map<string, number[]>()
  for (const [run, { places: passed }] of runs.entries()) for (const place of new Set(passed)) passing.set(place, [...passing.get(place) ?? [], run])
  const together = new Map<string, Around[]>()
  for (const [place, some] of passing) together.set(some.join(), [...together.get(some.join()) ?? [], arounds.get(place)!])
  const measured = await areasAround([...together.values()].map(joined), ways, pause)
  if (!measured) return null
  const pieces = piecesOf(measured.areas)
  const boxes = pieces.map(([outer]) => boxOf(outer!))
  const blocks = await blocksNear(boxes, pause)
  await pause()
  const numbered = blocks.map((block, i) => ({ ...block, i }))
  const passed = runs.map((): (Block & { i: number })[] => [])
  for (const [at, some] of [...together.keys()].entries()) {
    if (at % 50 === 0) await pause()
    const inside = blocksInside(piecesOf([measured.areas[at]!]), numbered)
    for (const run of some.split(',')) passed[Number(run)]!.push(...inside)
  }
  const counts = new Float64Array(blocks.length)
  // Which run passed each block last, so that a run that stops near it twice counts once.
  const last = new Int32Array(blocks.length).fill(-1)
  for (const [run, { trips }] of runs.entries()) for (const { i } of passed[run]!) {
    if (last[i] === run) continue
    last[i] = run
    counts[i] = counts[i]! + trips
  }
  await pause()
  const costs = await networkCost(cost, pause)
  return {
    pieces, boxes, streetsFrom: measured.streetsFrom, far: measured.far,
    trips: new Map(blocks.flatMap(({ geoid }, i) => (counts[i] ? [[geoid, counts[i]!] as const] : []))),
    routes: Object.fromEntries(Object.entries(known).map(([key, { miles, span, from }]) => {
      const { hours = 0, trips = 0 } = costs.routes[key]?.year ?? {}
      return [key, { miles: Number(miles.toFixed(2)), hours, trips, span: span === null ? null : Number(span.toFixed(2)), ...(from !== undefined && { from: Number(from.toFixed(2)) }) }]
    })),
  }
}

const GROUPS: readonly EquityGroup[] = ['minority', 'lowIncome']
const tidySums = (sums: EquitySums) => Object.fromEntries(Object.entries(sums).map(([key, value]) => [key, tidy(value)])) as unknown as EquitySums
const digits = (value: number, places: number) => Number(value.toFixed(places))
export const equity = comparing(served, async (found, before, { census, lowIncome, geography }, pause): Promise<Equity> => {
  const { blocks, groups, residentsOf } = await livingNear([...found.boxes, ...before?.boxes ?? []], census, pause)
  const was = before?.trips ?? found.trips
  const near = blocks.filter(({ geoid, residents }) => residents > 0 && (was.has(geoid) || found.trips.has(geoid)))
  const placed = near.map((block) => ({ ...block, before: was.get(block.geoid) ?? 0, after: found.trips.get(block.geoid) ?? 0 }))
  await pause()
  const shareOf = (group: EquityGroup) => ({ area }: LivingBlock) => groups(area)[group === 'lowIncome' ? lowIncome : group]
  const sums = (some: typeof placed) => Object.fromEntries(GROUPS.map((group) => [group, sumsOf(some, shareOf(group))])) as Record<EquityGroup, EquitySums>
  const { mapped } = placed.length ? await reporting({ ...(geography && { geography }) }, geography && geography.kind !== 'hex' ? [...found.pieces, ...before?.pieces ?? []] : [], [...found.boxes, ...before?.boxes ?? []], pause) : { mapped: {} as Awaited<ReturnType<typeof reporting>>['mapped'] }
  const { areas, cellAcres } = mapped
  const { grid, blocksIn } = areas ? { grid: [0, 0] as LngLat, blocksIn: groupedByArea(areas, placed, geography!.kind === 'census') }
    : placed.length ? hexagonsOf(placed, placed, undefined, cellAcres) : { grid: [0, 0] as LngLat, blocksIn: new Map<number, LivingBlock[]>() }
  return {
    streetsFrom: found.streetsFrom ?? before?.streetsFrom ?? null, far: [...new Set([...found.far, ...before?.far ?? []])],
    residents: residentsOf(near), everyone: tidySums(sumsOf(placed)),
    groups: Object.fromEntries(Object.entries(sums(placed)).map(([group, own]) => [group, tidySums(own)])) as Equity['groups'],
    grid, ...(cellAcres && { cellAcres }), ...(areas && { areas: Object.fromEntries(Object.entries(areas).map(([id, one]) => [id, { ...one, parts: rounded(one.parts) }])) }),
    hexagons: [...blocksIn].filter(([, some]) => some.length).map(([id, some]) => {
      const [all, own] = [sumsOf(some as typeof placed), sums(some as typeof placed)]
      return {
        id, residents: digits(all.residents, 1), trips: digits(all.after / all.residents, 1), ...(before && { before: digits(all.before / all.residents, 1) }),
        minority: digits(own.minority.residents / all.residents, 3), lowIncome: digits(own.lowIncome.residents / all.residents, 3),
      }
    }).sort((a, b) => b.residents - a.residents || a.id - b.id),
    routes: found.routes, ...(before && { before: { routes: before.routes } }),
  }
})
