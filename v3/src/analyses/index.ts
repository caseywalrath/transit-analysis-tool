// The analyses: what each is called, what it starts with, and the question that its answer depends on.
import type { CoverageQuestion, ProfileQuestion, ReachQuestion } from '../data/answers.ts'
import type { CostQuestion } from '../data/costs.ts'
import type { DemandQuestion, FieldAsked } from '../data/demand.ts'
import type { DrawnScored, RouteScoresQuestion } from '../data/routeScores.ts'
import type { StopsQuestion } from '../data/stops.ts'
import type { TimesQuestion } from '../data/times.ts'
import type { RouteAround, StopNears } from '../data/transit.ts'
import type { DrawnPattern } from '../engines/gtfs/drawn.ts'
import { oftenOf } from '../engines/often.ts'
import { FT_PER_MI, lengthMi } from '../engines/paths.ts'
import { bandsOn, tripsOn } from '../engines/schedule.ts'
import { pointAlong } from '../engines/stopPlacing.ts'
import { everyAt } from '../engines/transitLines.ts'
import { aroundOf, aroundRoute, delaysOf, stopIdsOf, usualRule, walkedWays, waysOf, type Around, type RuleFor, type Ways } from '../project/around.ts'
import { censusFor } from '../project/forecast.ts'
import { usedBy, visibleIds } from '../project/items.ts'
import { milesOf } from '../project/near.ts'
import { drawnParts, everyOf, hasStops, linesOf, partsOf, patternOut } from '../project/network.ts'
import { chosenRoutes, feedKey, hasRoutes, isFeed, isThere, stopsIn } from '../project/routes.ts'
import { costRouteOf, drawingsOf, patternsOf, scheduleOf, speedOf } from '../project/transit.ts'
import type { AnalysisKind, DayType, Feature, Id, LngLat, NearRule, Project, Result, ResultOf, RouteChoice, TimesMeasure, TransitRoute } from '../project/types.ts'

interface Questions { areaProfile: ProfileQuestion; coverage: CoverageQuestion; reach: ReachQuestion; demand: DemandQuestion; routeScores: RouteScoresQuestion; times: TimesQuestion; cost: CostQuestion; stops: StopsQuestion }
type Start<K extends AnalysisKind> = Omit<ResultOf<K>, 'id' | 'name' | 'kind' | 'inputsHash' | 'output'>
export interface Analysis<K extends AnalysisKind> {
  name: string
  /** What it starts with, given the keys of what is selected. Null when the project has nothing it could be about. */
  start: (project: Project, selected: readonly string[]) => Start<K> | null
  /** Everything the answer depends on. Null when nothing is chosen. */
  ask: (project: Project, result: ResultOf<K>) => Questions[K] | null
}

/** What something can be measured around: anything but text. */
export function isPlace(project: Project, key: string): boolean {
  const inFeed = feedKey(key)
  if (inFeed) return isFeed(project.layers[inFeed.layerId])
  return key in project.transitRoutes || (key in project.features && project.features[key]!.type !== 'text')
}
export const isRoute = (project: Project, key: string): boolean => isThere(project, key, 'route')
export const isPoint = (project: Project, key: string): boolean => isThere(project, key, 'stop')
export const isStop = (project: Project, key: string): boolean => {
  if (feedKey(key)) return isPoint(project, key)
  const point = project.features[key]
  return point?.type === 'point' && (point.role === 'stop' || usedBy(project).has(key))
}
const listed = (project: Project, test: (project: Project, id: Id) => boolean) => project.order.filter((id) => test(project, id))
/** Drawings and stops that no transit route uses. */
const isOnItsOwn = (project: Project, id: Id) => isPlace(project, id) && !usedBy(project).has(id)
const some = (keys: readonly string[]) => (keys.length ? [...keys] : null)
/** Those selected, or all. */
const routesFrom = (project: Project, selected: readonly string[]): RouteChoice => some(selected.filter((key) => isRoute(project, key))) ?? 'all'
/** How far is near a stop of a feed. */
function nearsOf(project: Project, ruleFor: (kind: 'bus' | 'rail') => NearRule): StopNears {
  const nearOf = (kind: 'bus' | 'rail') => {
    const rule = ruleFor(kind)
    return { miles: milesOf(rule, project.study.walking.speedMph), delays: rule.along === 'straight' ? null : delaysOf(project, rule.minutes !== undefined) }
  }
  return { bus: nearOf('bus'), rail: nearOf('rail') }
}
const waysFor = (project: Project, arounds: readonly Around[], near: StopNears | undefined): Ways => (near?.bus.delays || near?.rail.delays ? walkedWays(project) : waysOf(project, arounds))

const areaProfile: Analysis<'areaProfile'> = {
  name: 'Area profile',
  start(project, selected) {
    const { areaId } = project.study
    const ids = some(selected.filter((key) => isPlace(project, key))) ?? some(areaId ? [areaId] : []) ?? some(listed(project, ({ transitRoutes }, id) => id in transitRoutes)) ?? some(listed(project, isOnItsOwn))
    return ids && { inputs: { ids }, shade: 'residents' }
  },
  ask(project, { inputs: { ids, near, whole, future } }) {
    const ruleFor: RuleFor = near ? () => near : usualRule(project)
    const things = ids.filter((id) => isPlace(project, id)).map((id) => ({ id, around: feedKey(id) ? null : aroundOf(project, [id], ruleFor, whole) }))
    const routes = things.flatMap(({ id }) => (feedKey(id)?.kind === 'route' ? [id] : []))
    const feeds = things.some(({ around }) => !around) ? { feeds: chosenRoutes(project, routes).feeds, stops: stopsIn(project, ids), near: nearsOf(project, ruleFor), ...(whole && { whole }) } : null
    return things.length ? { things, feeds, ways: waysFor(project, things.flatMap(({ around }) => around ?? []), feeds?.near), census: censusFor(project, future) } : null
  },
}

/** What is near a drawn transit route: at the stops where it is frequent, and at the others. */
function nearRoute(project: Project, route: TransitRoute, day: DayType, frequentMin: number, ruleFor: RuleFor): RouteAround {
  const patterns = patternsOf(route)
  // Without any times it may still run, so it is only not known to be frequent.
  const isUntimed = patterns.every((pattern) => !Object.values(scheduleOf(route, pattern)).flat().length)
  const at = everyAt(linesOf(project, route, day), partsOf(project.study))
  const around = (test: (every: number | null) => boolean) => (hasStops(route)
    ? aroundRoute(project, route, stopIdsOf(project, patterns).filter((id) => test(at.get(id) ?? null)), [], ruleFor)
    : aroundRoute(project, route, [], patterns.filter((pattern) => test(oftenOf(bandsOn(scheduleOf(route, pattern), day)))), ruleFor))
  const isFrequent = (every: number | null) => every !== null && every <= frequentMin
  return { id: route.id, every: everyOf(project, route, day), frequent: around(isFrequent), other: around((every) => !isFrequent(every) && (isUntimed || every !== null)) }
}
const coverage: Analysis<'coverage'> = {
  name: 'Coverage',
  start(project, selected) {
    const areaId = areaFrom(project, selected)
    return hasRoutes(project) ? { inputs: { routes: routesFrom(project, selected), ...(areaId && { areaId }), frequentMin: 15 } } : null
  },
  ask(project, { inputs: { routes: chosen, areaId = project.study.areaId, day = project.study.day, frequentMin, near, future } }) {
    const usual = usualRule(project)
    const ruleFor: RuleFor = (kind, id) => (kind === 'point' ? undefined : near?.[kind]) ?? usual(kind, id)
    const { drawn, feeds: parts } = chosenRoutes(project, chosen)
    if (!drawn.length && !parts.length) return null
    const routes = drawn.map((route) => nearRoute(project, route, day, frequentMin, ruleFor))
    const feeds = parts.length ? { feeds: parts, day, parts: partsOf(project.study), frequentMin, near: nearsOf(project, ruleFor) } : null
    const area = areaId ? project.features[areaId] : undefined
    return {
      routes, feeds, area: area?.type === 'polygon' ? area.parts : null,
      ways: waysFor(project, routes.flatMap(({ frequent, other }): Around[] => [frequent, other]), feeds?.near), census: censusFor(project, future),
    }
  },
}

const reach: Analysis<'reach'> = {
  name: 'Reach',
  start(project, selected) {
    const chosen = selected.filter((key) => isPoint(project, key))
    const visible = visibleIds(project)
    const own = listed(project, (_, id) => isPoint(project, id) && isOnItsOwn(project, id) && visible.has(id))
    const ids = some(chosen) ?? some(own.length > 10 ? own.slice(0, 1) : own) ?? some(listed(project, isPoint).slice(0, 1))
    return ids && { inputs: { ids, minutes: [5, 10, 15] } }
  },
  ask(project, { inputs: { ids, minutes, transit, future } }) {
    const { walking: { speedMph }, day } = project.study
    const places = ids.filter((id) => isPoint(project, id)).map((id) => { const point = project.features[id]; return { id, at: point?.type === 'point' ? point.at : null } })
    if (!places.length || !minutes.length) return null
    const limits = [...new Set(minutes)].sort((a, b) => a - b).map((one) => ({ minutes: one, miles: milesOf({ along: 'streets', minutes: one }, speedMph) }))
    const { drawn, feeds } = chosenRoutes(project, transit?.routes ?? [])
    const on = transit?.day ?? day
    return {
      places, stops: stopsIn(project, ids), limits, transit: transit ? { drawn: drawnParts(project, drawn, on), feeds, day: on, from: transit.from, to: transit.to, mph: speedMph } : null,
      delays: delaysOf(project, true), ways: walkedWays(project), census: censusFor(project, future),
    }
  },
}

/** A polygon chosen by itself, unless it is the study area anyway. */
const areaFrom = (project: Project, selected: readonly string[]): Id | undefined =>
  (selected.length === 1 && project.features[selected[0]!]?.type === 'polygon' && selected[0] !== project.study.areaId ? selected[0] : undefined)
const MILE: NearRule = { along: 'straight', miles: 1 }
/** Where a map of hexagons is of. Null in a project without any place. */
function fieldOf(project: Project, areaId: Id | null | undefined): FieldAsked | null {
  const area = areaId ? project.features[areaId] : undefined
  if (area?.type === 'polygon') return { area: area.parts, around: null, feeds: null }
  const ids = listed(project, (_, id) => id in project.transitRoutes || (id in project.features && isOnItsOwn(project, id)))
  const { feeds } = chosenRoutes(project, 'all')
  const near = { miles: 1, delays: null }
  return ids.length || feeds.length ? { area: null, around: ids.length ? aroundOf(project, ids, () => MILE, true) : null, feeds: feeds.length ? { feeds, stops: [], near: { bus: near, rail: near } } : null } : null
}
const demand: Analysis<'demand'> = {
  name: 'Demand map',
  start(project, selected) {
    const areaId = areaFrom(project, selected)
    return fieldOf(project, areaId ?? project.study.areaId) && { inputs: { ...(areaId && { areaId }) }, shade: 'demand' }
  },
  ask(project, { inputs: { areaId = project.study.areaId, without, future } }) {
    const field = fieldOf(project, areaId)
    if (!field) return null
    const census = censusFor(project, future)
    if (!without) return { ...field, without: null, ways: { closed: [], links: [] }, census }
    const { drawn, feeds: parts } = chosenRoutes(project, without.routes)
    const { day = project.study.day, frequentMin } = without
    const ruleFor = usualRule(project)
    const routes = drawn.map((route) => nearRoute(project, route, day, frequentMin ?? 0, ruleFor))
    const feeds = parts.length ? { feeds: parts, day, parts: partsOf(project.study), frequentMin: frequentMin ?? 0, near: nearsOf(project, ruleFor) } : null
    return { ...field, without: { routes, feeds, onlyFrequent: frequentMin !== undefined }, ways: waysFor(project, routes.flatMap(({ frequent, other }): Around[] => [frequent, other]), feeds?.near), census }
  },
}

/** In place of stops, for what is drawn without any. */
const EVERY_MI = 0.25
const placed = (path: readonly LngLat[]): { miles: number; stops: { at: LngLat; mi: number }[] } => {
  const miles = lengthMi(path)
  const count = Math.max(1, Math.round(miles / EVERY_MI))
  return { miles, stops: miles > 0 ? Array.from({ length: count + 1 }, (_, i) => ({ at: pointAlong(path, (i / count) * miles * FT_PER_MI), mi: (i / count) * miles })) : [] }
}
/** Patterns with their stops, or with places along them when none of them has any. */
function drawnPlaces(id: Id, patterns: readonly (DrawnPattern & { path: readonly LngLat[] })[]): { id: Id; patterns: DrawnPattern[]; stops: { id: string; name: string; at: LngLat }[] } {
  const stops: { id: string; name: string; at: LngLat }[] = []
  return {
    id, stops,
    patterns: patterns.map(({ path, ...pattern }) => {
      const { miles, stops: own } = placed(path)
      const named = own.map(({ at, mi }, i) => ({ id: `${pattern.id}~${i}`, at, mi }))
      stops.push(...named.map(({ id: stop, at }) => ({ id: stop, name: '', at })))
      return { ...pattern, miles, stops: named.map(({ id: stop, mi }) => ({ id: stop, mi })) }
    }),
  }
}
const isLine = (feature: Feature | undefined) => feature?.type === 'line' || feature?.type === 'route'
function scoredRoute(project: Project, route: TransitRoute, day: DayType, ruleFor: RuleFor): DrawnScored {
  const patterns = patternsOf(route)
  const bands = patterns.flatMap((pattern) => bandsOn(scheduleOf(route, pattern), day).filter((band) => tripsOn([band])))
  const starts = bands.flatMap((band) => { const trips = tripsOn([band]); return [band.from, band.from + (trips - 1) * band.everyMin] })
  return {
    key: route.id,
    around: aroundRoute(project, route, stopIdsOf(project, patterns), patterns, ruleFor),
    part: hasStops(route) ? drawnParts(project, [route], day)[0]! : drawnPlaces(route.id, route.directions.flatMap(({ id, patterns: own }) => own.map((pattern) => patternOut(project, route, id, pattern, [day])))),
    runs: { every: everyOf(project, route, day), trips: tripsOn(bands), from: starts.length ? Math.min(...starts) : null, to: starts.length ? Math.max(...starts) : null, mph: speedOf(project, route) },
    paths: drawingsOf(route).flatMap((id) => { const feature = project.features[id]; return feature?.type === 'line' || feature?.type === 'route' ? [feature.path] : [] }),
  }
}
/** A line that is no transit route: there and back along it. */
function scoredLine(project: Project, id: Id, ruleFor: RuleFor): DrawnScored[] {
  const line = project.features[id]
  if (line?.type !== 'line' && line?.type !== 'route') return []
  const none = { weekday: [], saturday: [], sunday: [] }
  return [{
    key: id, around: aroundOf(project, [id], () => ruleFor('bus')), paths: [line.path], runs: { every: null, trips: 0, from: null, to: null, mph: null },
    part: drawnPlaces(id, [line.path, line.path.toReversed()].map((path, i) => ({ id: `${id}${i}`, directionId: String(i), path, bands: none, runMinutes: 0, miles: 0, stops: [] }))),
  }]
}
/** What a frequent route runs. */
export const SAME_SERVICE = { every: 15, from: 360, to: 1320, mph: 12 }
const routeScores: Analysis<'routeScores'> = {
  name: 'Route scores',
  start(project, selected) {
    const isAlone = (id: Id) => isLine(project.features[id]) && isOnItsOwn(project, id)
    const [routes, lines] = [selected.filter((key) => isRoute(project, key)), selected.filter(isAlone)]
    if (lines.length) return { inputs: { routes, lines, same: SAME_SERVICE } }
    if (hasRoutes(project)) return { inputs: { routes: routesFrom(project, selected) } }
    const all = listed(project, (_, id) => isAlone(id))
    return all.length ? { inputs: { routes: [], lines: all, same: SAME_SERVICE } } : null
  },
  ask(project, { inputs: { routes, lines = [], day = project.study.day, same, future } }) {
    const { drawn, feeds } = chosenRoutes(project, routes)
    const ruleFor = usualRule(project)
    const own = [...drawn.map((route) => scoredRoute(project, route, day, ruleFor)), ...lines.flatMap((id) => scoredLine(project, id, ruleFor))]
    if (!own.length && !feeds.length) return null
    const near = nearsOf(project, ruleFor)
    return {
      drawn: own, feeds: feeds.length ? { feeds, near } : null, day, parts: partsOf(project.study), same: same ?? null, mph: project.study.walking.speedMph,
      ways: waysFor(project, own.map(({ around }) => around), feeds.length ? near : undefined), census: censusFor(project, future),
    }
  },
}

const times: Analysis<'times'> = {
  name: 'Travel times',
  start(project, selected) {
    if (!hasRoutes(project)) return null
    const ids = selected.filter((key) => isPoint(project, key))
    const areaId = areaFrom(project, selected)
    return { inputs: { measure: ids.length > 1 ? 'between' : ids.length ? 'to' : 'jobs', ids, ...(areaId && { areaId }), minutes: 45, transit: { routes: 'all', from: 420, to: 480 } } }
  },
  ask(project, { inputs: { measure, ids, areaId = project.study.areaId, minutes, transit, future } }) {
    const { walking: { speedMph }, day } = project.study
    const places = measure === 'jobs' ? [] : ids.filter((id) => isPoint(project, id)).map((id) => { const point = project.features[id]; return { id, at: point?.type === 'point' ? point.at : null } })
    const { drawn, feeds } = chosenRoutes(project, transit.routes)
    const field = measure === 'between' ? null : fieldOf(project, areaId)
    if ((!drawn.length && !feeds.length) || places.length < { between: 2, to: 1, jobs: 0 }[measure] || (measure !== 'between' && !field)) return null
    const on = transit.day ?? day
    return {
      measure, places, stops: measure === 'jobs' ? [] : stopsIn(project, ids), field, minutes: measure === 'jobs' ? minutes : 0,
      transit: { drawn: drawnParts(project, drawn, on), feeds, day: on, from: transit.from, to: transit.to, mph: speedMph }, census: censusFor(project, measure === 'between' ? null : future),
    }
  },
}

const cost: Analysis<'cost'> = {
  name: 'Service and cost',
  start: (project, selected) => (hasRoutes(project) ? { inputs: { routes: routesFrom(project, selected) } } : null),
  ask(project, { inputs: { routes } }) {
    const { drawn, feeds } = chosenRoutes(project, routes)
    const { perHour, hours, layover, deadheadPercent, days } = project.study.cost
    if (!drawn.length && !feeds.length) return null
    return { drawn: drawn.map((route) => ({ id: route.id, runs: costRouteOf(project, route), perHour: route.costPerHour ?? perHour })), feeds, settings: { perHour, hours, layover, deadheadPercent, days } }
  },
}

const stops: Analysis<'stops'> = {
  name: 'Stops',
  start(project, selected) {
    const chosen = some(selected.filter((key) => isStop(project, key)))
    return hasRoutes(project) ? { inputs: { routes: chosen ? 'all' : routesFrom(project, selected), ...(chosen && { stops: chosen }), closeFt: 600 } } : null
  },
  ask(project, { inputs: { routes, stops: only, day = project.study.day, closeFt } }) {
    const { drawn, feeds } = chosenRoutes(project, routes)
    if ((!drawn.length && !feeds.length) || only?.length === 0) return null
    const lines = drawn.flatMap((route) => linesOf(project, route, day))
    const own = [...new Set(lines.flatMap((line) => line.stops))].flatMap((id) => { const point = project.features[id]; return point?.type === 'point' ? [{ id, at: point.at }] : [] })
    return { drawn: { lines, stops: own }, feeds, day, parts: partsOf(project.study), closeFt, only: only ? [...only].sort() : null, mph: project.study.walking.speedMph }
  },
}

export const ANALYSES: { [K in AnalysisKind]: Analysis<K> } = { areaProfile, coverage, reach, demand, routeScores, times, cost, stops }
/** Whether residents and jobs are part of its answer. */
export const hasPeople = ({ kind, inputs }: Pick<Result, 'kind' | 'inputs'>): boolean => kind !== 'cost' && kind !== 'stops' && !(kind === 'times' && (inputs as { measure: TimesMeasure }).measure === 'between')
/** By what they answer. */
export const HEADINGS: { heading: string; kinds: AnalysisKind[] }[] = [
  { heading: 'Who is nearby', kinds: ['areaProfile', 'coverage', 'reach'] },
  { heading: 'Where to run', kinds: ['demand', 'routeScores', 'times'] },
  { heading: 'What it takes', kinds: ['cost', 'stops'] },
]
/** The question of any result. */
export const questionOf = <K extends AnalysisKind>(project: Project, result: ResultOf<K>): Questions[K] | null => (ANALYSES[result.kind as K] as Analysis<K>).ask(project, result)
