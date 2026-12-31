import { brokenLinks } from './check.ts'
import { PER_JOB } from '../engines/demand.ts'
import { USUAL_ADA } from '../engines/serviceHours.ts'
import type { DemandResult, FlowsResult, FrequencyResult, Id, Layer, Look, NearRule, ParatransitArea, Project, Result, RouteKey, ShapesSource, Study, TransitRoute, ZoneService } from './types.ts'

export type OpenProblem = 'notProject' | 'newer' | 'damaged'
export class OpenError extends Error {
  problem: OpenProblem
  constructor(problem: OpenProblem, detail = '') {
    super(`Cannot open project: ${problem} ${detail}`.trim())
    this.name = 'OpenError'
    this.problem = problem
  }
}

/** Whether saved data is from before the current format. It is brought up to date when it opens, and an older app cannot read it after that. */
export const isOlder = (data: unknown): boolean => ((data as Partial<Project> | null)?.version as number) < 26

/** Checks saved data, whatever its age, and brings it up to the current shape. */
export function readProject(data: unknown): Project {
  const saved = data as Partial<Project> | null
  if (typeof saved !== 'object' || saved?.format !== 'transit-analysis' || typeof saved.version !== 'number') throw new OpenError('notProject')
  if (saved.version > 26) throw new OpenError('newer')
  let [project, broken]: [Project | null, string[]] = [null, []]
  try {
    const [version, recent] = [saved.version as number, (saved.version as number) === 1 ? fromVersion1(saved as unknown as OldProject) : saved as Project]
    project = fromVersion8(fromVersion7(fromVersion6(fromVersion5(version < 4 ? fromVersion3(version < 3 ? fromVersion2(recent) : recent) : recent, version)), version), version)
    if (version < 11) project = fromVersion10(project)
    if (version < 16) project = fromVersion15(project)
    if (version < 20) project = fromVersion19(project)
    if (version < 21) project = fromVersion20(project)
    if (version < 22) project = fromVersion21(project)
    // Version 23 only had more: what is new is explained by being left out.
    if (version < 24) project = fromVersion23(project)
    if (version < 25) project = fromVersion24(project)
    if (version < 26) project = fromVersion25(project)
    broken = brokenLinks(project)
  } catch {
    throw new OpenError('damaged')
  }
  if (broken.length) throw new OpenError('damaged', broken.join('; '))
  return project
}

type OldProject = Omit<Project, 'version' | 'study'> & { study: Omit<Study, 'near'> & { near: { bus: NearRule; rail: NearRule; site: NearRule } } }
/** Every layer held shapes until version 4. */
type OldLayer = Layer & { source: ShapesSource }
/** A site was a third kind of point, with its own look and distance. */
function fromVersion1({ study: { near: { bus, rail, site }, ...study }, features, ...rest }: OldProject): Project {
  return {
    ...rest, version: 26,
    study: { ...study, near: { point: site, bus, rail } },
    features: Object.fromEntries(Object.entries(features).map(([id, feature]) => [id, feature.type === 'point' && (feature.role as string) === 'site'
      ? { ...feature, role: null, look: { color: '#b83280', size: 14, icon: 'ring', ...feature.look } } : feature])),
  }
}

/** The inside of a polygon was a fixed part of the opacity of its outline. That of the study area had no color. */
function fromVersion2({ features, layers, ...rest }: Project): Project {
  const { areaId } = rest.study
  const filled = <T extends { look?: Look }>(items: Record<Id, T>, part: number, isFilled: (item: T) => boolean) =>
    Object.fromEntries(Object.entries(items).map(([id, item]) => [id, item.look?.opacity !== undefined && isFilled(item) ? { ...item, look: { ...item.look, fill: Math.round(item.look.opacity * part * 100) / 100 } } : item]))
  return { ...rest, version: 26, features: filled(features, 0.25, ({ id, type }) => type === 'polygon' && id !== areaId), layers: filled(layers as Record<Id, OldLayer>, 0.2, ({ source }) => source.has.includes('polygon')) }
}

/** One date was meant for every feed. No project had a feed yet. */
function fromVersion3({ study, ...rest }: Project): Project {
  const { feedDate: _, ...kept } = study as Study & { feedDate?: string | null }
  return { ...rest, version: 26, study: kept }
}

/** Coverage had one frequency to set, and Route scores could follow the timetable. Answers of another shape are worked out again. */
function fromVersion5(project: Project, version: number): Project {
  if (version > 5) return project
  return {
    ...project, version: 26,
    results: Object.fromEntries(Object.entries(project.results).map(([id, result]) => {
      if (result.kind !== 'coverage' && (result.kind as string) !== 'routeScores' && result.kind !== 'cost') return [id, result]
      const { frequentMin, same, ...inputs } = result.inputs as typeof result.inputs & { frequentMin?: number; same?: unknown }
      // Colors were chosen for classes that are no longer there.
      const { colors, ...look } = result.look ?? {}
      return [id, { ...result, inputs, ...(result.kind === 'coverage' && result.look && { look }), output: null, inputsHash: '' } as Result]
    })),
  }
}

/** A list of networks that nothing used. Version 10 only added the link with the costing tool, version 12 a kind of result and what carries ADA paratransit, version 13 another kind and what an agency says about its paratransit, versions 14, 15 and 17 one more kind each, and version 19 zones with a service of their own. */
function fromVersion6({ networks: _, ...project }: Project & { networks?: unknown }): Project {
  return { ...project, version: 26 }
}

/** Route reach was a score, called Route scores. */
function fromVersion7(project: Project, version: number): Project {
  if (version > 7) return project
  return {
    ...project,
    // Every class of a layer had as many values, and where they end is saved.
    layers: Object.fromEntries(Object.entries(project.layers).map(([id, layer]) => [id, layer.look?.by?.edges ? { ...layer, look: { ...layer.look, by: { ...layer.look.by, method: 'quantile' } } } as Layer : layer])),
    results: Object.fromEntries(Object.entries(project.results).map(([id, result]) => ((result.kind as string) === 'routeScores'
      ? [id, { ...result, kind: 'routeReach', name: result.name.replace(/Route Scores(?=(, \d{4})?( \d+)?$)/, 'Route Reach'), inputs: { ...result.inputs, minutes: 45 }, output: null, inputsHash: '' } as Result] : [id, result]))),
  }
}

/** Layover and deadhead were shares of running time. The same hours, as shares of the revenue and platform hours that they are part of. */
function fromVersion8(project: Project, version: number): Project {
  if (version > 8) return project
  const { cost } = project.study
  const [layover, deadhead] = [cost.layover.percent, cost.deadheadPercent]
  return { ...project, study: { ...project.study, cost: { ...cost, layover: { percent: 100 * layover / (100 + layover) }, deadheadPercent: 100 * deadhead / (100 + layover + deadhead) } } }
}

// Previously an omitted boundary followed the project's single area, even after a result was saved.
function fromVersion10(project: Project): Project {
  const { areaId } = project.study
  if (!areaId) return project
  const results = Object.fromEntries(Object.entries(project.results).map(([id, result]) => {
    if (result.kind !== 'coverage' && result.kind !== 'demand' && result.kind !== 'times') return [id, result]
    if (result.inputs.areaId || ('around' in result.inputs && result.inputs.around)) return [id, result]
    return [id, { ...result, inputs: { ...result.inputs, areaId } } as Result]
  }))
  const area = project.features[areaId]
  if (area?.type !== 'polygon') return project
  const { groupId, ...polygon } = area
  const next: Project = { ...project, results, features: { ...project.features, [areaId]: { ...polygon, studyArea: true } } }
  if (groupId && !Object.values(next.features).some(item => item.groupId === groupId) && !Object.values(next.transitRoutes).some(item => item.groupId === groupId)) {
    next.groups = { ...project.groups }
    delete next.groups[groupId]
    next.order = next.order.filter(id => id !== groupId)
  }
  return next
}

/** Every legend showed. Now only that of what was last selected does, and those that someone keeps open. */
function fromVersion15(project: Project): Project {
  const kept = <T extends Layer | Result>(items: Record<Id, T>): Record<Id, T> => Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { ...item, keepsLegend: true }]))
  const routes = Object.entries(project.transitRoutes as Record<Id, Omit<TransitRoute, 'replaces'> & { replaces?: RouteKey }>)
    .map(([id, { replaces, ...route }]): [Id, TransitRoute] => [id, { ...route, ...(replaces && { replaces: [replaces] }) }])
  return { ...project, version: 26, transitRoutes: Object.fromEntries(routes), layers: kept(project.layers), results: kept(project.results) }
}

/** A microtransit zone had one hub, and now any number of hubs or set points. */
function fromVersion19(project: Project): Project {
  const listed = <T extends object>(service: T & { hub?: Id }): T => { const { hub, ...rest } = service; return { ...rest, ...(hub && { points: [hub] }) } as unknown as T }
  return {
    ...project, version: 26,
    features: Object.fromEntries(Object.entries(project.features).map(([id, feature]) => [id, feature.type === 'polygon' && feature.zone ? { ...feature, zone: listed(feature.zone) } : feature])),
    results: Object.fromEntries(Object.entries(project.results).map(([id, result]) => [id, result.kind === 'microtransit' || result.kind === 'commingling' ? { ...result, inputs: listed(result.inputs) } as Result : result])),
  }
}

/** Connections were between the cities of one area, or some polygons. A map of commutes went without arrows unless someone asked for them. */
function fromVersion20(project: Project): Project {
  const commutes = ({ areaId, lines, ...inputs }: FlowsResult['inputs']): FlowsResult['inputs'] => (inputs.show === 'connections'
    ? { ...inputs, ...(lines && { lines }), between: inputs.between ?? (areaId ? [areaId] : []) }
    : { ...inputs, ...(areaId && { areaId }), ...(lines ? { lines } : { lines: 'all', arrows: 0 }) })
  // Paratransit has one distance for all of its views, that of today. A service area had its own.
  const { miles = USUAL_ADA.miles } = project.study.paratransit ?? {}
  type OldArea = ParatransitArea & { walking?: number | null }
  const counted = ({ walking = null, ...area }: OldArea): ParatransitArea => ({ ...area, groups: [walking, null, null] })
  // Areas around some points were one more way to divide a map. They are now areas of their own around the places that it is about.
  type OldMap = Omit<DemandResult['inputs'], 'geography'> & { geography?: { kind: string; ids: Id[]; rule: NearRule } }
  const placed = (inputs: DemandResult['inputs']): DemandResult['inputs'] => {
    const { geography, ...rest } = inputs as unknown as OldMap
    if (geography?.kind !== 'walk') return inputs
    const { areaId: _, around: __, buffers: ___, ...others } = rest
    return geography.ids.length ? { ...others, around: geography.ids, within: geography.rule, separate: true } : rest
  }
  const next = (result: Result): Result => {
    if (result.kind === 'flows') return { ...result, inputs: commutes(result.inputs) }
    if (result.kind === 'demand') return { ...result, inputs: placed(result.inputs) }
    if (result.kind === 'adaArea') return miles === USUAL_ADA.miles ? result : { ...result, inputs: { miles: USUAL_ADA.miles, ...result.inputs } }
    if (result.kind === 'paratransit') return { ...result, shows: 'cost', who: 'walking', output: result.output && { ...result.output, base: counted(result.output.base), scenario: counted(result.output.scenario) } }
    return result
  }
  return { ...project, version: 26, results: Object.fromEntries(Object.entries(project.results).map(([id, result]) => [id, next(result)])) }
}

/** Service levels counted who is near transit beside the streets. That is a view of its own now, the one that was Transit Coverage. */
function fromVersion21(project: Project): Project {
  const next = (result: Result): Result => {
    if (result.kind !== 'frequency') return result
    const { people: _, ...inputs } = result.inputs as FrequencyResult['inputs'] & { people?: boolean }
    const { people: __, streetsFrom: ___, far: ____, ...output } = (result.output ?? {}) as NonNullable<FrequencyResult['output']> & { people?: unknown; streetsFrom?: unknown; far?: unknown }
    return { ...result, inputs, output: result.output && output }
  }
  return { ...project, version: 26, results: Object.fromEntries(Object.entries(project.results).map(([id, result]) => [id, next(result)])) }
}

/** Residents to a household, by which the published densities for households and for residents compare. */
const PER_HOME = 2.2
const OLD_PAIRS = { densityHigh: ['homes15', 'jobs15', 12, 13], densityMedium: ['homes30', 'jobs30', 6, 8], densityLow: ['homes60', 'jobs60', 3, 4] } as const
/**
 * Homes or jobs alone supported a frequency, and now residents and jobs together have a rating. A density that someone typed becomes the
 * lower of the two, counted the new way, so that no place that had enough of either falls short. A frequency of every 10 minutes could
 * come before the others.
 */
function fromVersion23(project: Project): Project {
  const { tenMinute: _, assumptions, ...study } = project.study as Study & { tenMinute?: unknown }
  const old = { ...assumptions } as Record<string, number>
  const pairs = Object.entries(OLD_PAIRS).map(([id, [homes, jobs, ...usual]]) => {
    const [ofHomes, ofJobs] = [old[homes] ?? usual[0], old[jobs] ?? usual[1]]
    const isUsual = ofHomes === usual[0] && ofJobs === usual[1]
    delete old[homes]
    delete old[jobs]
    return [id, isUsual ? null : Math.round(2 * Math.min(PER_HOME * ofHomes, PER_JOB * ofJobs)) / 2] as const
  })
  for (const [id, density] of pairs) if (density !== null) old[id] = density
  // An answer that is locked keeps what it had. The two best classes are both High.
  const rated = <T extends { supports?: number | null }>(one: T): T => (one.supports ? { ...one, supports: one.supports - 1 } : one)
  const next = (result: Result): Result => {
    if ((result.kind !== 'demand' && result.kind !== 'routeReach') || !result.output) return result
    const { tenMinute, ...output } = result.output as typeof result.output & { tenMinute?: true }
    if (!tenMinute) return result
    const { colors, ...look } = result.look ?? {}
    const found = 'hexagons' in output ? { ...output, hexagons: output.hexagons.map((one) => rated(one)) }
      : { ...output, routes: output.routes.map((one) => rated({ ...one, ...(one.segments && { segments: { ...one.segments, all: one.segments.all.map((part) => rated(part)) } }) })) }
    return { ...result, ...(result.look && { look }), output: found } as Result
  }
  return {
    ...project, version: 26, study: { ...study, ...(Object.keys(old).length > 0 && { assumptions: old as NonNullable<Study['assumptions']> }) },
    results: Object.fromEntries(Object.entries(project.results).map(([id, result]) => [id, next(result)])),
  }
}

function fromVersion24(project: Project): Project {
  const assumptions = { saturdayShare: 35, sundayShare: 25, ...project.study.assumptions }
  return { ...project, version: 26, study: { ...project.study, assumptions } }
}

function fromVersion25(project: Project): Project {
  // The old switch allowed the full Settings limits whenever sharing was enabled.
  const prior = (service: ZoneService): ZoneService => service.alone ? service : { ...service, longDetours: true }
  const features = { ...project.features }
  for (const feature of Object.values(features)) {
    if (feature.type === 'polygon' && feature.zone) features[feature.id] = { ...feature, zone: prior(feature.zone) }
  }
  const results = { ...project.results }
  for (const result of Object.values(results)) {
    if (result.kind === 'microtransit' || result.kind === 'commingling') {
      results[result.id] = { ...result, inputs: { ...result.inputs, ...prior(result.inputs) } }
    }
  }
  return { ...project, version: 26, features, results }
}
