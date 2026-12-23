// The analyses: what each is called, what it starts with, and the question that its answer depends on.
import type { CoverageQuestion, ProfileQuestion, ReachQuestion } from '../data/answers.ts'
import type { CostQuestion } from '../data/costs.ts'
import type { StopsQuestion } from '../data/stops.ts'
import type { RouteAround, StopNears } from '../data/transit.ts'
import { oftenOf } from '../engines/often.ts'
import { bandsOn } from '../engines/schedule.ts'
import { everyAt } from '../engines/transitLines.ts'
import { aroundOf, aroundRoute, delaysOf, stopIdsOf, usualRule, walkedWays, waysOf, type Around, type RuleFor, type Ways } from '../project/around.ts'
import { usedBy, visibleIds } from '../project/items.ts'
import { milesOf } from '../project/near.ts'
import { drawnParts, everyOf, hasStops, linesOf, partsOf } from '../project/network.ts'
import { chosenRoutes, feedKey, hasRoutes, isFeed, isThere, stopsIn } from '../project/routes.ts'
import { costRouteOf, patternsOf, scheduleOf } from '../project/transit.ts'
import type { AnalysisKind, DayType, Id, NearRule, Project, ResultOf, RouteChoice, TransitRoute } from '../project/types.ts'

interface Questions { areaProfile: ProfileQuestion; coverage: CoverageQuestion; reach: ReachQuestion; cost: CostQuestion; stops: StopsQuestion }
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
  ask(project, { inputs: { ids, near, whole } }) {
    const ruleFor: RuleFor = near ? () => near : usualRule(project)
    const things = ids.filter((id) => isPlace(project, id)).map((id) => ({ id, around: feedKey(id) ? null : aroundOf(project, [id], ruleFor, whole) }))
    const routes = things.flatMap(({ id }) => (feedKey(id)?.kind === 'route' ? [id] : []))
    const feeds = things.some(({ around }) => !around) ? { feeds: chosenRoutes(project, routes).feeds, stops: stopsIn(project, ids), near: nearsOf(project, ruleFor), ...(whole && { whole }) } : null
    return things.length ? { things, feeds, ways: waysFor(project, things.flatMap(({ around }) => around ?? []), feeds?.near), census: project.study.census } : null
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
    const areaId = selected.length === 1 && project.features[selected[0]!]?.type === 'polygon' && selected[0] !== project.study.areaId ? selected[0] : undefined
    return hasRoutes(project) ? { inputs: { routes: routesFrom(project, selected), ...(areaId && { areaId }), frequentMin: 15 } } : null
  },
  ask(project, { inputs: { routes: chosen, areaId = project.study.areaId, day = project.study.day, frequentMin, near } }) {
    const usual = usualRule(project)
    const ruleFor: RuleFor = (kind, id) => (kind === 'point' ? undefined : near?.[kind]) ?? usual(kind, id)
    const { drawn, feeds: parts } = chosenRoutes(project, chosen)
    if (!drawn.length && !parts.length) return null
    const routes = drawn.map((route) => nearRoute(project, route, day, frequentMin, ruleFor))
    const feeds = parts.length ? { feeds: parts, day, parts: partsOf(project.study), frequentMin, near: nearsOf(project, ruleFor) } : null
    const area = areaId ? project.features[areaId] : undefined
    return {
      routes, feeds, area: area?.type === 'polygon' ? area.parts : null,
      ways: waysFor(project, routes.flatMap(({ frequent, other }): Around[] => [frequent, other]), feeds?.near), census: project.study.census,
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
  ask(project, { inputs: { ids, minutes, transit } }) {
    const { walking: { speedMph }, day, census } = project.study
    const places = ids.filter((id) => isPoint(project, id)).map((id) => { const point = project.features[id]; return { id, at: point?.type === 'point' ? point.at : null } })
    if (!places.length || !minutes.length) return null
    const limits = [...new Set(minutes)].sort((a, b) => a - b).map((one) => ({ minutes: one, miles: milesOf({ along: 'streets', minutes: one }, speedMph) }))
    const { drawn, feeds } = chosenRoutes(project, transit?.routes ?? [])
    const on = transit?.day ?? day
    return {
      places, stops: stopsIn(project, ids), limits, transit: transit ? { drawn: drawnParts(project, drawn, on), feeds, day: on, from: transit.from, to: transit.to, mph: speedMph } : null,
      delays: delaysOf(project, true), ways: walkedWays(project), census,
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

export const ANALYSES: { [K in AnalysisKind]: Analysis<K> } = { areaProfile, coverage, reach, cost, stops }
/** By what they answer. */
export const HEADINGS: { heading: string; kinds: AnalysisKind[] }[] = [
  { heading: 'Who is nearby', kinds: ['areaProfile', 'coverage', 'reach'] },
  { heading: 'What it takes', kinds: ['cost', 'stops'] },
]
/** The question of any result. */
export const questionOf = <K extends AnalysisKind>(project: Project, result: ResultOf<K>): Questions[K] | null => (ANALYSES[result.kind as K] as Analysis<K>).ask(project, result)
