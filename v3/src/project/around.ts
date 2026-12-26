// Where things are measured from and how far, ready for the worker. The one place that decides what is near a thing.
import { placesAlong } from '../engines/areas.ts'
import type { Delays, WalkLink } from '../engines/streets.ts'
import { kindOfMode, milesOf, nearKind, type NearKind } from './near.ts'
import { patternsOf, stopsOf } from './transit.ts'
import type { Id, LngLat, NearRule, Pattern, Project, TransitRoute } from './types.ts'

export interface Around {
  /** Places measured in a straight line. */
  straight: { id: Id; at: LngLat; miles: number }[]
  /** Places measured along streets, those with the same distance together. */
  walks: { places: { id: Id; at: LngLat }[]; miles: number; delays: Delays }[]
  /** Paths measured in a straight line. */
  paths: { path: LngLat[]; miles: number }[]
  /** Taken as they are. */
  parts: LngLat[][][]
}
/** What walking has to go by. */
export interface Ways { closed: number[]; links: WalkLink[] }
/** The distance for a point, or for one of these kinds without a point of its own. */
export type RuleFor = (kind: NearKind, id?: Id) => NearRule

/** A walk to a path starts from places this close together along it. */
export const ALONG_MI = 0.05

/** A thing's own distance, or the study's. */
export const usualRule = ({ features, study }: Project): RuleFor => (kind, id) => {
  const feature = id === undefined ? undefined : features[id]
  return ((feature?.type === 'point' || feature?.type === 'line' || feature?.type === 'route') && feature.near) || study.near[kind]
}

/** Gathers what is within reach of some things together, each point once. */
function gather(project: Project, ruleFor: RuleFor) {
  const around: Around = { straight: [], walks: [], paths: [], parts: [] }
  const seen = new Set<Id>()
  const { walking } = project.study
  const walkOf = (rule: NearRule) => {
    const miles = milesOf(rule, walking.speedMph)
    const delays = delaysOf(project, rule.minutes !== undefined)
    let walk = around.walks.find((one) => one.miles === miles && one.delays.major === delays.major && one.delays.minor === delays.minor)
    if (!walk) around.walks.push(walk = { places: [], miles, delays })
    return walk
  }
  const addPoint = (id: Id, kind: NearKind) => {
    const point = project.features[id]
    if (point?.type !== 'point' || seen.has(id)) return
    seen.add(id)
    const rule = ruleFor(kind, id)
    if (rule.along === 'straight') around.straight.push({ id, at: point.at, miles: milesOf(rule, walking.speedMph) })
    else walkOf(rule).places.push({ id, at: point.at })
  }
  const addPath = (id: Id, kind: NearKind, isItself = false) => {
    const drawing = project.features[id]
    if (drawing?.type !== 'line' && drawing?.type !== 'route') return
    // A transit route goes by its own kind of distance, whatever the line it follows had.
    const rule = ruleFor(kind, isItself ? id : undefined)
    if (rule.along === 'straight') around.paths.push({ path: drawing.path, miles: milesOf(rule, walking.speedMph) })
    else walkOf(rule).places.push(...placesAlong(drawing.path, ALONG_MI).map((at) => ({ id, at })))
  }
  return { around, addPoint, addPath }
}
/** What is within reach of some things together. A polygon is taken as it is. */
export function aroundOf(project: Project, ids: readonly Id[], ruleFor: RuleFor = usualRule(project), whole = false): Around {
  const { around, addPoint, addPath } = gather(project, ruleFor)
  for (const id of ids) {
    const feature = project.features[id]
    if (feature?.type === 'point') addPoint(id, nearKind(project, id))
    else if (feature?.type === 'polygon') around.parts.push(...feature.parts)
    else if (feature) addPath(id, 'point', true)
    const route = project.transitRoutes[id]
    if (route) join(around, aroundRoute(project, route, whole ? [] : stopIdsOf(project, patternsOf(route)), patternsOf(route), ruleFor, whole))
  }
  return around
}
/** What is within reach of some of a transit route's stops, or along these patterns when it has no stops at all or `whole` says so. */
export function aroundRoute(project: Project, route: TransitRoute, stopIds: Iterable<Id>, patterns: readonly Pattern[], ruleFor: RuleFor, whole = false): Around {
  const { around, addPoint, addPath } = gather(project, ruleFor)
  const kind = kindOfMode(route.mode)
  for (const stop of stopIds) addPoint(stop, kind === 'rail' ? kind : stopKind(project, stop))
  if (whole || !stopIdsOf(project, patternsOf(route)).length) for (const id of new Set(patterns.map(({ path }) => path.featureId))) addPath(id, kind)
  return around
}
function join(around: Around, more: Around): void {
  for (const key of ['straight', 'walks', 'paths', 'parts'] as const) (around[key] as unknown[]).push(...more[key])
}
/** What is within reach of any of some things. Those with the same distance are one walk, which takes no longer than that of one of them. */
export function joined(all: readonly Around[]): Around {
  const around: Around = { straight: [], walks: [], paths: [], parts: [] }
  for (const { walks, ...one } of all) {
    join(around, { ...one, walks: [] })
    for (const { places, miles, delays } of walks) {
      const same = around.walks.find((walk) => walk.miles === miles && walk.delays.major === delays.major && walk.delays.minor === delays.minor)
      if (same) same.places.push(...places)
      else around.walks.push({ places: [...places], miles, delays })
    }
  }
  return around
}
/** Miles lost at each crossing. A distance is only a distance: waiting to cross counts when walking is timed. */
export function delaysOf({ study: { walking } }: Project, isTimed: boolean): Delays {
  const perSec = isTimed ? walking.speedMph / 3600 : 0
  return { major: walking.majorCrossingSec * perSec, minor: walking.minorCrossingSec * perSec }
}
/** A stop that a transit route uses is one, whatever its type says. */
const stopKind = (project: Project, id: Id): NearKind => (nearKind(project, id) === 'rail' ? 'rail' : 'bus')
/** The stops that trips of these patterns reach, each once. */
export const stopIdsOf = (project: Project, patterns: readonly Pattern[]): Id[] => [...new Set(patterns.flatMap((pattern) => stopsOf(project, pattern)))]

/** What walking in a project has to go by. */
export const walkedWays = ({ features, study }: Project): Ways => ({
  closed: study.walking.closedStreets,
  links: Object.values(features).flatMap((feature) => (feature.type === 'line' && feature.walkLink ? [{ id: feature.id, path: feature.path }] : [])),
})
/** The same, but nothing when none of these is walked, so that closing a street changes no answer it plays no part in. */
export const waysOf = (project: Project, arounds: readonly Around[]): Ways => (arounds.some(({ walks }) => walks.length) ? walkedWays(project) : { closed: [], links: [] })
