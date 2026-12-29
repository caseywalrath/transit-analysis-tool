// What a result is called until someone names it: what it is about, then the analysis.
import { ANALYSES, hasPeople, isStop } from './analyses/index.ts'
import { openedFeed, pairsMeant, routeShown, stopShown } from './feeds.ts'
import { futureOf } from './project/forecast.ts'
import { membersOf } from './project/items.ts'
import { feedKey, feedsIn, networkMeant, routeKey, routesOf } from './project/routes.ts'
import { parentArea } from './project/studyAreas.ts'
import type { AnalysisKind, FlowsResult, FrequencyResult, FutureYear, Id, ParatransitResult, Project, ReachResult, Result, RouteReachResult, RoutesChosen, TimesResult } from './project/types.ts'

type About = Pick<Result, 'kind' | 'inputs'> & { shows?: ParatransitResult['shows'] }
/** More numbers than this hide the name of the analysis. */
const MOST_NUMBERS = 3

function nameOfOne(project: Project, key: string): string {
  const route = routeShown(project, key)
  if (route) return route.number ? `Route ${route.number}` : route.name
  return project.features[key]?.name ?? stopShown(project, key)?.name ?? ''
}
function nameOfAll(project: Project, keys: readonly string[]): string {
  if (keys.length < 2) return keys[0] === undefined ? '' : nameOfOne(project, keys[0])
  const chosen = new Set(keys)
  const isAll = (some: readonly string[]) => some.length === chosen.size && some.every((key) => chosen.has(key))
  const feed = feedsIn(project).find((layer) => feedKey(keys[0]!)?.layerId === layer.id && isAll(openedFeed(layer)?.routes.map(({ id }) => routeKey(layer.id, id)) ?? []))
  if (feed) return feed.name
  const groupId = (project.features[keys[0]!] ?? project.transitRoutes[keys[0]!])?.groupId
  if (groupId && isAll(membersOf(project, groupId))) return project.groups[groupId]!.name
  const routes = keys.flatMap((key) => routeShown(project, key) ?? [])
  if (routes.length < keys.length) return `${keys.length} ${keys.every((key) => isStop(project, key)) ? 'Stops' : 'Features'}`
  const numbers = routes.map(({ number }) => number)
  return numbers.length <= MOST_NUMBERS && numbers.every(Boolean) ? `Routes ${numbers.join(', ')}` : `${keys.length} Routes`
}
/** With only one of each that is another one changed. */
const namesOf = (project: Project, { routes, network }: RoutesChosen) =>
  nameOfAll(project, network === 'compare' ? pairsMeant(project, routes).map(({ existing, proposed }) => proposed ?? existing!) : routes as string[])
/** Empty for the whole project. */
function subjectOf(project: Project, about: About, called?: string): string {
  const { kind, inputs } = about as Result
  const area = (id: Id | undefined) => (id ? project.features[id]?.name ?? '' : '')
  const place = ({ areaId, around }: { areaId?: Id; around?: Id[] }) => (around ? nameOfAll(project, around) : area(areaId))
  switch (kind) {
    case 'areaProfile': case 'reach': return nameOfAll(project, inputs.ids)
    case 'microtransit': case 'commingling': return inputs.zones.length > 1 ? `${inputs.zones.length} Zones` : area(inputs.zones[0])
    case 'adaArea': case 'paratransit': case 'coverage': return inputs.routes === 'all' ? area(inputs.areaId) : namesOf(project, inputs)
    case 'frequency': return inputs.lines?.length ? nameOfAll(project, inputs.lines) : inputs.routes === 'all' ? area(inputs.areaId) : namesOf(project, inputs)
    case 'cost': case 'equity': return inputs.routes === 'all' ? '' : namesOf(project, inputs)
    case 'ridership': return inputs.routes === 'all' ? '' : namesOf(project, { routes: inputs.routes, network: 'compare' })
    case 'demand': return place(inputs)
    case 'flows': return inputs.show !== 'connections' ? area(inputs.areaId) : (inputs.between ?? []).length > 1 ? `${inputs.between!.length} ${called ? 'Areas' : 'Locations'}` : area(inputs.between?.[0])
    case 'routeReach': return inputs.routes === 'all' && !inputs.lines?.length ? '' : nameOfAll(project, [...inputs.routes === 'all' ? [] : inputs.routes, ...inputs.lines ?? []])
    case 'times': return inputs.measure === 'jobs' ? place(inputs) : nameOfAll(project, inputs.measure === 'between' ? [...new Set([...inputs.ids, ...inputs.ends ?? []])] : inputs.ids)
    case 'stops': return inputs.stops ? nameOfAll(project, inputs.stops) : inputs.routes === 'all' ? '' : nameOfAll(project, inputs.routes)
  }
}
/** What it is called under its study area, whose name is above it already. */
export function shortName(project: Project, result: Result): string {
  const area = project.features[parentArea(project, result) ?? '']
  return area && result.name.startsWith(`${area.name} `) ? result.name.slice(area.name.length + 1) : result.name
}
const SMALL = new Set(['and', 'of'])
const titled = (text: string) => text.split(' ').map((word) => (SMALL.has(word) ? word : word[0]!.toUpperCase() + word.slice(1))).join(' ')
/** The year that its residents and jobs are for, unless that is today. */
export const yearOf = (project: Project, about: About): number | undefined => (hasPeople(about) && !('overTime' in about.inputs && about.inputs.overTime) ? futureOf(project, (about.inputs as { future?: FutureYear | null }).future)?.year : undefined)
/** What an analysis was called before. Results in saved projects still have that name. */
const FORMER: Partial<Record<AnalysisKind, string>> = { demand: 'Transit Demand', flows: 'Commute Flows', adaArea: 'ADA Service Area', reach: 'Travelshed', times: 'Travel Times', coverage: 'Transit Coverage', frequency: 'Service Levels', routeReach: 'Route Access' }
const formerIn = ({ kind, name }: Result): string | undefined => (kind === 'times' && /Travel Times (From|To|Between) /.test(name) ? undefined : kind === 'paratransit' ? (/Paratransit(?! (Demand|Cost))/.test(name) ? 'Paratransit' : undefined) : kind === 'frequency' && /(Street|Corridor) Service Levels/.test(name) ? undefined : kind === 'routeReach' && name.includes('Segment Market Analysis') ? 'Segment Market Analysis' : FORMER[kind] && name.includes(FORMER[kind]) ? FORMER[kind] : undefined)
/** What an analysis with several views is called in each. */
function viewName({ kind, inputs, shows }: About): string {
  const name = titled(ANALYSES[kind].name)
  switch (kind) {
    case 'adaArea': return 'Paratransit Area'
    case 'commingling': return 'Commingling'
    case 'paratransit': return `Paratransit ${shows === 'demand' ? 'Demand' : 'Cost'}`
    case 'frequency': return `${(inputs as FrequencyResult['inputs']).lines ? 'Corridor' : 'Street'} ${name}`
    // One that is about some transit routes or lines says so already.
    case 'routeReach': { const { routes, lines = [] } = inputs as RouteReachResult['inputs']; return routes === 'all' && !lines.length ? `Route ${name}` : name }
    default: return name
  }
}
/** They say which way the commutes go. */
function flowsName({ show, between = [] }: FlowsResult['inputs'], subject: string): string {
  if (!subject) return 'Commute Flows'
  return show === 'connections' ? `Commutes ${between.length > 1 ? 'Between' : 'in'} ${subject}` : `Workers ${show === 'home' ? 'Into' : 'Out of'} ${subject}`
}
/** They say which places a trip is to or from. */
function travelName({ kind, inputs }: ReachResult | TimesResult, subject: string, isChange: boolean): string {
  const view = kind === 'reach' ? inputs.to ? 'To' : 'From' : { from: 'From', to: 'To', between: 'Between', jobs: null }[inputs.measure]
  if (!view) return [subject, 'Job Access', isChange && 'Change'].filter(Boolean).join(' ')
  return [isChange ? 'Travel Time Change' : 'Travel Times', ...(subject ? [view, subject] : [])].join(' ')
}
const plainName = (project: Project, about: About, called?: string) => {
  const [subject, name, chosen] = [subjectOf(project, about, called), called ?? viewName(about), routesOf(about)]
  if (about.kind === 'flows' && !called) return flowsName(about.inputs as FlowsResult['inputs'], subject)
  const network = chosen && networkMeant(project, chosen.network)
  // What paratransit takes is always beside today.
  const title = network === 'compare' && about.kind !== 'equity' && about.kind !== 'paratransit' ? `${name} Change` : network === 'existing' && chosen!.network && chosen!.routes === 'all' ? `Existing ${name}` : name
  if ((about.kind === 'reach' || about.kind === 'times') && !called) return `${title.startsWith('Existing ') ? 'Existing ' : ''}${travelName(about as ReachResult | TimesResult, subject, network === 'compare')}`
  // A line that is called a corridor says so itself.
  if (/\bcorridor$/i.test(subject)) return `${subject} ${title.replace(/^Corridor /, '')}`
  // The stops of a stop are itself.
  return about.kind === 'stops' && /\bStops$/.test(subject) ? subject : [subject, title].filter(Boolean).join(' ')
}
const usualName = (project: Project, about: About, called?: string) => {
  const [name, year] = [plainName(project, about, called), yearOf(project, about)]
  return year ? `${name}, ${year}` : name
}
/** Its usual name when that has the wrong year, or none: the year can change in the settings, or go with its layer. */
export function nameWithYear(project: Project, result: Result): string | null {
  const year = yearOf(project, result)
  if (!year && !/, \d{4}( \d+)?$/.test(result.name)) return null
  const called = formerIn(result)
  const name = plainName(project, result, called)
  const [ending, was] = result.name.startsWith(name) ? /^(?:, (\d{4}))?(?: \d+)?$/.exec(result.name.slice(name.length)) ?? [] : []
  return ending === undefined || was === (year && String(year)) ? null : newName(project, result, result.id, called)
}
/** The usual name, with a number after it if another result has it. */
export function newName(project: Project, about: About, id: Id, called?: string): string {
  const taken = new Set(Object.values(project.results).filter((one) => one.id !== id).map(({ name }) => name))
  const name = usualName(project, about, called)
  let own = name
  for (let n = 2; taken.has(own); n++) own = `${name} ${n}`
  return own
}
/** Whether a result still has its usual name, so that it follows what the result is about. */
export function hasUsualName(project: Project, result: Result): boolean {
  const name = usualName(project, result, formerIn(result))
  return result.name === name || (result.name.startsWith(`${name} `) && /^\d+$/.test(result.name.slice(name.length + 1)))
}
