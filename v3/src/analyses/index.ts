// The analyses: what each is called, what it starts with, and the question that its answer depends on.
import type { CoverageQuestion, ProfileQuestion, ReachQuestion } from '../data/answers.ts'
import { bandsOn, bestEvery } from '../engines/schedule.ts'
import { aroundOf, aroundRoute, delaysOf, usualRule, walkedWays, waysOf, type Around, type RuleFor } from '../project/around.ts'
import { usedBy, visibleIds } from '../project/items.ts'
import { milesOf } from '../project/near.ts'
import { patternsOf, scheduleOf } from '../project/transit.ts'
import type { AnalysisKind, Id, Project, ResultOf, TransitRoute } from '../project/types.ts'

interface Questions { areaProfile: ProfileQuestion; coverage: CoverageQuestion; reach: ReachQuestion }
type Start<K extends AnalysisKind> = Omit<ResultOf<K>, 'id' | 'name' | 'kind' | 'inputsHash' | 'output'>
export interface Analysis<K extends AnalysisKind> {
  name: string
  /** What it starts with, given what is selected. Null when the project has nothing it could be about. */
  start: (project: Project, selected: readonly Id[]) => Start<K> | null
  /** Everything the answer depends on. Null when nothing is chosen. */
  ask: (project: Project, result: ResultOf<K>) => Questions[K] | null
}

/** What something can be measured around: anything drawn but text. */
export const isPlace = ({ features, transitRoutes }: Project, id: Id): boolean => id in transitRoutes || (id in features && features[id]!.type !== 'text')
const isPoint = ({ features }: Project, id: Id) => features[id]?.type === 'point'
const listed = (project: Project, test: (project: Project, id: Id) => boolean) => project.order.filter((id) => test(project, id))
/** Drawings and stops that no transit route uses. */
const isOnItsOwn = (project: Project, id: Id) => isPlace(project, id) && !usedBy(project).has(id)
const some = (ids: readonly Id[]) => (ids.length ? [...ids] : null)

const areaProfile: Analysis<'areaProfile'> = {
  name: 'Area profile',
  start(project, selected) {
    const { areaId } = project.study
    const ids = some(selected.filter((id) => isPlace(project, id))) ?? some(areaId ? [areaId] : []) ?? some(listed(project, ({ transitRoutes }, id) => id in transitRoutes)) ?? some(listed(project, isOnItsOwn))
    return ids && { inputs: { ids }, shade: 'residents' }
  },
  ask(project, { inputs: { ids, near } }) {
    const ruleFor: RuleFor = near ? () => near : usualRule(project)
    const things = ids.filter((id) => isPlace(project, id)).map((id) => ({ id, around: aroundOf(project, [id], ruleFor) }))
    return things.length ? { things, ways: waysOf(project, things.map(({ around }) => around)), census: project.study.census } : null
  },
}

/** Those a coverage result is about, in the order of the list. */
export const routesIn = ({ transitRoutes, order }: Project, { inputs: { routes } }: ResultOf<'coverage'>): TransitRoute[] =>
  order.flatMap((id) => (transitRoutes[id] && (routes === 'all' || routes.includes(id)) ? [transitRoutes[id]] : []))

const coverage: Analysis<'coverage'> = {
  name: 'Coverage',
  start(project, selected) {
    const routes = some(selected.filter((id) => id in project.transitRoutes))
    const areaId = selected.length === 1 && project.features[selected[0]!]?.type === 'polygon' && selected[0] !== project.study.areaId ? selected[0] : undefined
    return Object.keys(project.transitRoutes).length ? { inputs: { routes: routes ?? 'all', ...(areaId && { areaId }), frequentMin: 15 } } : null
  },
  ask(project, result) {
    const { areaId = project.study.areaId, day = project.study.day, frequentMin, near } = result.inputs
    const usual = usualRule(project)
    const ruleFor: RuleFor = (kind, id) => (kind === 'point' ? undefined : near?.[kind]) ?? usual(kind, id)
    const routes = routesIn(project, result).map((route) => {
      const patterns = patternsOf(route).map((pattern) => ({ pattern, every: bestEvery(bandsOn(scheduleOf(route, pattern), day)) }))
      // Without any times it may still run, so it is only not known to be frequent.
      const isUntimed = patternsOf(route).every((pattern) => !Object.values(scheduleOf(route, pattern)).flat().length)
      const isFrequent = ({ every }: { every: number | null }) => every !== null && every <= frequentMin
      const stops = (some: typeof patterns) => aroundRoute(project, route, some.map(({ pattern }) => pattern), ruleFor)
      const runs = patterns.flatMap(({ every }) => every ?? [])
      return {
        id: route.id, every: runs.length ? Math.min(...runs) : null,
        frequent: stops(patterns.filter(isFrequent)), other: stops(patterns.filter((one) => !isFrequent(one) && (isUntimed || one.every !== null))),
      }
    })
    const area = areaId ? project.features[areaId] : undefined
    if (!routes.length) return null
    return { routes, area: area?.type === 'polygon' ? area.parts : null, ways: waysOf(project, routes.flatMap(({ frequent, other }): Around[] => [frequent, other])), census: project.study.census }
  },
}

const reach: Analysis<'reach'> = {
  name: 'Reach',
  start(project, selected) {
    const chosen = selected.filter((id) => isPoint(project, id))
    const visible = visibleIds(project)
    const own = listed(project, (_, id) => isPoint(project, id) && isOnItsOwn(project, id) && visible.has(id))
    const ids = some(chosen) ?? some(own.length > 10 ? own.slice(0, 1) : own) ?? some(listed(project, isPoint).slice(0, 1))
    return ids && { inputs: { ids, minutes: [5, 10, 15] } }
  },
  ask(project, { inputs: { ids, minutes } }) {
    const { speedMph } = project.study.walking
    const places = ids.flatMap((id) => { const point = project.features[id]; return point?.type === 'point' ? [{ id, at: point.at }] : [] })
    if (!places.length || !minutes.length) return null
    const limits = [...new Set(minutes)].sort((a, b) => a - b).map((one) => ({ minutes: one, miles: milesOf({ along: 'streets', minutes: one }, speedMph) }))
    return { places, limits, delays: delaysOf(project, true), ways: walkedWays(project), census: project.study.census }
  },
}

export const ANALYSES: { [K in AnalysisKind]: Analysis<K> } = { areaProfile, coverage, reach }
/** The question of any result. */
export const questionOf = <K extends AnalysisKind>(project: Project, result: ResultOf<K>): Questions[K] | null => (ANALYSES[result.kind as K] as Analysis<K>).ask(project, result)
