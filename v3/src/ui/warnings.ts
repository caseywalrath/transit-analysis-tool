// The only interface text that may be a full sentence: a number is wrong, incomplete or out of date, or an action failed.
// Everything else is a name, a value or a short label.
import type { Unread } from '../data/openFile.ts'
import type { FeedFigures } from '../engines/gtfs/figures.ts'
import type { FeedProblem } from '../engines/gtfs/health.ts'
import type { Counts } from '../engines/people.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import { routeShown, stopShown } from '../feeds.ts'
import { notDrawn } from '../project/costing.ts'
import type { RouteGap } from '../project/costingRecord.ts'
import { hasOverlaps } from '../project/geography.ts'
import { itemOf, nameOf } from '../project/items.ts'
import { LARGE_SQ_MI, PLACE_MI, type TripPattern } from '../engines/microtransit.ts'
import { whole } from '../format.ts'
import { assumed } from '../project/assumptions.ts'
import { MOST_VEHICLES } from '../engines/dispatch.ts'
import { flowJobs, hasTrips, isConnections } from '../project/flows.ts'
import { isNearZone, leastPlaces, patternOf, placesOf, runs, serviceFor, zonesOf } from '../project/microtransit.ts'
import { agencyOf } from '../project/paratransit.ts'
import { countedIn } from '../project/riders.ts'
import { chosenIn, hasRoutes, networkMeant, NETWORKS } from '../project/routes.ts'
import type { AdaArea, AdaAreaResult, AreaProfileResult, ComminglingResult, DemandResult, FeedSource, FlowsResult, Id, MicrotransitResult, Paratransit, ParatransitResult, Project, ReachResult, Result, RouteKey, TimesResult, TransitRoute } from '../project/types.ts'
import type { ResultProblem } from '../results.ts'
import { highBusCounts, ridersFor, type Doubt, type RiderEstimate } from '../ridership.ts'

/** Of those without a match, how many are named. */
const MOST_NAMES = 8
const fewOf = (names: readonly string[]) => `${names.slice(0, MOST_NAMES).join(', ')}${names.length > MOST_NAMES ? ` and ${(names.length - MOST_NAMES).toLocaleString('en-US')} more` : ''}`
export const routeNames = (routes: readonly TransitRoute[]): string => fewOf(routes.map(nameOf))
export const warnings = {
  notSaved: 'Not saved',
  updated: 'App was updated',
  outOfDate: 'Out of date',
  noReplay: 'No trips to show',
  tripFailed: 'Trip not found',
  manyHexagons: (count: number) => `About ${(Math.round(count / 1000) * 1000).toLocaleString('en-US')} hexagons`,
  wideMap: (sqMi: number) => `About ${(Math.round(sqMi / 10) * 10).toLocaleString('en-US')} square miles`,
  lockedOld: 'Locked. These figures are out of date.',
  noWayBack: 'Version 3.0.0 cannot open the project after it is saved here.',
  searchFailed: 'Search failed',
  noPlaces: 'No places found',
  inOtherTab: 'Open in another tab',
  newer: 'Made by a newer version',
  damaged: 'Damaged',
  streetsFailed: 'Street routing failed',
  crossStreetsFailed: 'Cross streets not found',
  strayStops: 'Stops are off the path',
  noPlace: (count: number, word: 'row' | 'shape') => `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'} without a place`,
  cannotRun: (names: string) => `Without trips between stops: ${names}`,
  noMatch: (names: readonly string[]) => `No match for ${fewOf(names)}`,
  noRoom: 'No room left in this browser',
  missingFile: 'File is missing',
  feedFailed: 'Transit feed could not be loaded',
  exportFailed: 'Export failed',
  tabBlocked: 'New tab blocked by the browser',
  noBoundary: 'Boundary not found',
  copyFailed: 'Copy failed',
  refreshFailed: 'Refresh failed',
  stopFailed: 'Loading stop failed',
  placesFailed: 'Places could not be loaded',
  noneHere: (names: readonly string[]) => `None here: ${fewOf(names)}`,
  tooLarge: 'Area is too large',
  timetablesFailed: 'GTFS feeds could not be loaded',
  noTimetables: 'No GTFS feeds here',
  noRoutes: 'No transit routes to ride',
  downloadFailed: 'Download failed',
  notHere: 'Not on this computer',
  linkFailed: 'Costing link could not be loaded',
  notSent: 'Changes could not be sent',
  tuningFailed: 'Network could not be read',
  fewRoutes: (rating: string, count: number) => `${rating}: ${count} transit route${count === 1 ? '' : 's'}, published value`,
  ratingOrder: (higher: string, lower: string) => `${higher} must exceed ${lower}`,
} as const

/** Why a file could not be read. */
export function unreadText({ name, problem, rows = [] }: Unread): string {
  switch (problem) {
    case 'projection': return `Unknown projection in ${name}`
    case 'empty': return `No shapes in ${name}`
    case 'newer': return `${name} is from a newer version`
    case 'damaged': return `${name} is damaged`
    case 'noAreas': return `Census areas in ${name} could not be loaded`
    case 'countPeriod': return `Counts skipped in ${name}. Expected daily boardings for one period.`
    case 'overlappingCounts': return `Counts skipped in ${name}. Overlapping totals for ${fewOf(rows)}.`
    case 'duplicateCounts': return `Counts skipped in ${name}. Duplicate rows: ${fewOf(rows)}.`
    case 'noMatch': return `Nothing here matches ${name}`
    default: return `Cannot read ${name}`
  }
}

export const dateText = (date: string) => new Date(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6))).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const today = () => {
  const now = new Date()
  return String(now.getFullYear() * 10_000 + (now.getMonth() + 1) * 100 + now.getDate())
}
/** Whether a date, as YYYYMMDD, is before today. */
export const isPast = (date: string): boolean => date < today()
/** What makes a feed's figures those of another time, or none at all. */
export function feedWarnings({ dates }: Pick<FeedSource, 'dates'>, range: { end: string } | null, figures: FeedFigures | null): string[] {
  const idle = figures ? DAY_TYPES.filter((day) => dates[day] && !Object.values(figures.routes).some(({ trips }) => trips[day])) : []
  return [
    ...(range && isPast(range.end) ? [`Timetable ended ${dateText(range.end)}`] : []),
    ...[...new Set(idle.map((day) => dates[day]!))].map((date) => `Nothing runs on ${dateText(date)}`),
  ]
}
/** What was found wrong in a feed. */
export const FEED_PROBLEMS: Record<FeedProblem, string> = {
  unknownRoute: 'Unknown routes',
  unknownStop: 'Unknown stops',
  unreadable: 'Unreadable times',
  backward: 'Backward times',
  tooFast: 'Impossible speeds',
  noPath: 'Missing paths',
}

/** What is wrong with the figures around points. */
export function nearProblems(area: 'failed' | 'tooLarge' | 'far' | null, counts: Counts | null): { text: string; canRetry?: boolean }[] {
  const found: { text: string; canRetry?: boolean }[] = []
  if (area === 'failed') found.push({ text: 'Streets could not be loaded', canRetry: true })
  if (area === 'tooLarge') found.push({ text: warnings.tooLarge })
  if (area === 'far') found.push({ text: 'No street nearby, straight line used' })
  if (!counts) return found
  const { residents, jobs } = counts
  const failed = [residents.problem === 'failed' && 'residents', jobs.problem === 'failed' && 'jobs'].filter((one) => one !== false).join(' and ')
  if (failed) found.push({ text: `${failed[0]!.toUpperCase()}${failed.slice(1)} could not be loaded`, canRetry: true })
  if (residents.problem === 'none') found.push({ text: 'No census data here' })
  if (residents.problem === 'partial') found.push({ text: 'Residents are incomplete' })
  if (jobs.problem === 'none' && residents.problem !== 'none') found.push({ text: 'No jobs data here' })
  if (jobs.problem === 'partial') found.push({ text: 'Jobs are incomplete' })
  if (jobs.problem === 'years') found.push({ text: `Jobs are from ${jobs.years.join(' and ')}` })
  return found
}

/** What the buttons beside a warning about a result do. */
export type Fix = 'retry' | 'reload' | 'change' | 'replaceFeed' | 'removeForecast' | 'copyDetails' | 'countsTable' | 'countsFile' | 'agency' | 'addFeed' | 'drawRoute'
export const FIXES: Record<Fix, string> = { retry: 'Retry', reload: 'Reload', change: 'Change', replaceFeed: 'Replace', removeForecast: 'Remove', copyDetails: 'Copy details', countsTable: 'Table', countsFile: 'File', agency: 'Settings', addFeed: 'Add GTFS feed', drawRoute: 'Draw transit route' }
export interface Fixable { text: string; fixes?: readonly Fix[] }
/** Each with what can help. Trying again only does where a download failed. */
const PROBLEMS: Record<ResultProblem, { text: string; fixes: readonly Fix[] }> = {
  streets: { text: 'Streets could not be loaded', fixes: ['retry'] },
  failed: { text: 'Census data could not be loaded', fixes: ['retry'] },
  tooLarge: { text: warnings.tooLarge, fixes: ['change'] },
  feed: { text: 'Transit feed is missing', fixes: ['replaceFeed'] },
  noTripPair: { text: 'A zone has no two distinct trip ends', fixes: ['change'] },
  forecast: { text: 'Forecast is missing', fixes: ['removeForecast'] },
  crashed: { text: 'Calculation failed', fixes: ['copyDetails'] },
  updated: { text: warnings.updated, fixes: ['reload'] },
}
export const problemText = (problem: ResultProblem): string => PROBLEMS[problem].text
/** The counts that a result's figures are part of. */
export function countsOf({ kind, output }: Result): Counts | null {
  if (!output) return null
  switch (kind) {
    case 'coverage': return output.whole ?? output.near.at(-1)!
    case 'reach': return output.times.at(-1) ?? null
    case 'adaArea': case 'paratransit': case 'microtransit': case 'commingling': case 'areaProfile': case 'demand': case 'routeReach': case 'ridership': case 'times': return output.counts
    case 'flows': return { residents: { value: 0, years: [], areas: 0 }, jobs: flowJobs(output) }
    case 'equity': return { residents: output.residents, jobs: { value: 0, years: [], areas: 0 } }
    default: return null
  }
}
const DOUBTS: { id: Doubt | 'high'; text: string }[] = [
  { id: 'none', text: 'Weekday riders needed' }, { id: 'idle', text: 'Riders without weekday trips' }, { id: 'high', text: 'Very high riders per revenue hour' },
  { id: 'few', text: 'Too few transit routes with riders' }, { id: 'large', text: 'Over twice or under half the trips' },
  { id: 'mixed', text: 'Loops and other transit routes compared' }, { id: 'far', text: 'Few similar transit routes' },
]
/** What makes estimates of riders less sure than their range says, or impossible. */
const doubtsAbout = (project: Project, found: readonly RiderEstimate[]): Fixable[] => (countedIn(project).length ? DOUBTS : DOUBTS.slice(0, 1)).flatMap(({ id, text }, _, { length }) => {
  // Without any count, that is all there is to say.
  const keys = id === 'high' ? highBusCounts(found) : found.filter(({ doubts }) => length === 1 || doubts.includes(id)).flatMap(({ existing, proposed, group }) => group?.existing ?? [proposed ?? existing!])
  const names = keys.flatMap((key) => { const route = routeShown(project, key); return route ? [route.number || route.name] : [] })
  if (!names.length) return []
  return [{ text: id === 'high' || names.length < found.length ? `${text}: ${fewOf(names)}` : text, ...((id === 'none' || id === 'few') && { fixes: ['countsTable', 'countsFile'] as const }) }]
})
/** Why a transit route from the costing tool is not on the map. */
export const GAPS: Record<RouteGap, string> = { locations: 'No stop locations', direction: 'No direction', times: 'Trips without times' }
/** The transit routes that are missing from a result, those with the same reason together. */
function missingFrom(project: Project, result: Result): Fixable[] {
  const found = new Map<string, string[]>()
  for (const { route: { number, name }, gap, isCosted } of notDrawn(project, result)) {
    const reason = result.kind === 'cost' && isCosted ? 'Only in the total' : GAPS[gap]
    found.set(reason, [...found.get(reason) ?? [], number || name])
  }
  return [...found].map(([reason, names]) => ({ text: `${reason}: ${fewOf(names)}` }))
}
/** Of points and stops. */
const namesOf = (project: Project, ids: readonly Id[]) => ids.flatMap((id) => { const item = itemOf(project, id); return item ? [nameOf(item)] : stopShown(project, id)?.name ?? [] })
/** Without a transit route there is no answer. Without a ride from a place, it only has what is near on foot, or nothing. */
function rideProblems(project: Project, { inputs, output }: ReachResult | TimesResult): Fixable[] {
  const { transit } = inputs
  if (!transit || (!inputs.ids.length && !('measure' in inputs && inputs.measure === 'jobs'))) return []
  const meant = networkMeant(project, transit.network)
  const chosen = (meant === 'compare' ? NETWORKS : [meant]).map((one) => chosenIn(project, transit.routes, one))
  // One that is locked keeps its answer.
  if (!output && !chosen.some(({ drawn, feeds }) => drawn.length || feeds.length)) return [{ text: warnings.noRoutes, fixes: hasRoutes(project) ? ['change'] : ['addFeed', 'drawRoute'] }]
  const empty = output && 'empty' in output ? output.empty ?? [] : []
  if (empty.length) return [{ text: `No residents or jobs in ${fewOf(namesOf(project, empty))}` }]
  const names = namesOf(project, output && 'idle' in output ? output.idle ?? [] : [])
  return names.length ? [{ text: `No rides in time from ${fewOf(names)}` }] : []
}
/** Areas that people chose can overlap, or not be chosen yet. */
function geographyProblems({ inputs: { geography, around }, output }: DemandResult | TimesResult): Fixable[] {
  if (around && !around.length) return [{ text: 'No places chosen' }]
  if (geography && 'ids' in geography && !geography.ids.length) return [{ text: 'No polygons chosen' }]
  return output && hasOverlaps(output) ? [{ text: 'Areas overlap, shared land counted once in totals' }] : []
}
const LEFT_OUT = { bare: 'Without a path or stations, left out', untimed: 'Without a schedule, counted at all times', outside: 'Not in service at the weekday peaks, left out' }
/** Transit routes that an ADA service area leaves out, or counts without knowing when they run. */
function corridorProblems(project: Project, { output }: AdaAreaResult): Fixable[] {
  if (!output) return []
  const both = [output, ...(output.before ? [output.before] : [])]
  const say = (text: string, of: (one: AdaArea) => RouteKey[]) => {
    const names = [...new Set(both.flatMap(of))].flatMap((key) => { const route = routeShown(project, key); return route ? [route.number || route.name] : [] })
    return names.length ? [{ text: `${text}: ${fewOf(names)}` }] : []
  }
  return [
    ...say(LEFT_OUT.bare, ({ bare }) => bare),
    ...say(LEFT_OUT.untimed, ({ routes, bare }) => Object.keys(routes).filter((key) => routes[key]!.ada === 'required' && !routes[key]!.runs && !bare.includes(key))),
    ...say(LEFT_OUT.outside, ({ outside }) => outside),
  ]
}
/** What the ADA area of an estimate goes without, and riders that it cannot tell apart. */
function basisProblems(project: Project, { byResidents, bare, untimed, outside }: Pick<Paratransit, 'byResidents' | 'bare' | 'untimed' | 'outside'>): Fixable[] {
  const say = (text: string, keys: readonly RouteKey[]) => {
    const names = keys.flatMap((key) => { const route = routeShown(project, key); return route ? [route.number || route.name] : [] })
    return names.length ? [{ text: `${text}: ${fewOf(names)}` }] : []
  }
  return [
    ...(byResidents ? [{ text: 'No data on difficulty walking, all residents used' }] : []),
    ...say(LEFT_OUT.bare, bare), ...say(LEFT_OUT.untimed, untimed.filter((key) => !bare.includes(key))), ...say(LEFT_OUT.outside, outside),
  ]
}
/** The rest of a profile over time is there. */
function periodProblems({ output }: AreaProfileResult): Fixable[] {
  const jobs = output?.over?.jobs
  if (!jobs || 'years' in jobs) return []
  return [jobs.problem === 'failed' ? { text: 'Jobs by year could not be loaded', fixes: ['retry'] } : { text: 'No jobs by year here' }]
}
/** Why there is no estimate, or what it goes by instead. */
function paratransitProblems(project: Project, { output, estimate, shows }: ParatransitResult): Fixable[] {
  if (!output) return []
  return [
    ...(estimate || shows !== 'cost' ? [] : agencyOf(project.study).trips === null ? [{ text: 'Paratransit trips per year needed', fixes: ['agency'] as const }] : output.base.sqMi ? [] : [{ text: 'Nothing requires paratransit today, no estimate' }]),
    ...basisProblems(project, output),
  ]
}
/** What the service of the zones lacks, which each may have of its own. */
function serviceProblems(project: Project, { inputs }: MicrotransitResult | ComminglingResult, where: string): Fixable[] {
  const zones = zonesOf(project, inputs.zones)
  const idle = zones.filter(({ id }) => !runs(serviceFor(project, id, inputs)))
  /** Each with what it goes by. */
  const services = zones.map((zone) => ({ zone, service: serviceFor(project, zone.id, inputs) }))
  const lacks = (pattern: TripPattern) => services.some(({ zone, service }) => patternOf(service) === pattern && placesOf(project, zone.parts, service).length < leastPlaces(pattern))
  // A hub that several zones share only has to be near one of them.
  const far = [...new Set(services.flatMap(({ service }) => service.points ?? []))].flatMap((id) => { const point = project.features[id]; return point?.type === 'point' && !services.some(({ zone, service }) => service.points?.includes(id) && isNearZone(zone.parts, point.at)) ? [nameOf(point)] : [] })
  return [
    ...(zones.length ? idle.length ? [{ text: idle.length < zones.length ? `No hours of service: ${fewOf(idle.map(nameOf))}` : 'No hours of service' }] : [] : runs(inputs) ? [] : [{ text: 'No hours of service' }]),
    ...(far.length ? [{ text: `Over ${PLACE_MI} mile from the ${where}, left out: ${fewOf(far)}` }] : []),
    ...(lacks('hubs') ? [{ text: 'No hub chosen' }] : []),
    ...(lacks('points') ? [{ text: 'Two or more set points needed' }] : []),
    ...(services.some(({ service }) => service.pattern && service.per1000 === undefined) ? [{ text: 'Trip rate is for trips anywhere, set your own' }] : []),
  ]
}
/** Zones without an answer, and those that the method suits less. */
function zoneProblems(project: Project, result: MicrotransitResult): Fixable[] {
  const { inputs: { zones }, output } = result
  const say = (text: string, some: readonly string[]) => (some.length ? [{ text: `${text}: ${fewOf(some)}` }] : [])
  const named = (test: (zone: NonNullable<typeof output>['zones'][number]) => boolean) => output?.zones.flatMap((zone) => { const feature = project.features[zone.id]; return feature && test(zone) ? [nameOf(feature)] : [] }) ?? []
  const least = assumed(project.study, 'tripsServed') / 100
  return [
    ...(zones.length ? [] : [{ text: 'No zones chosen' }]),
    ...serviceProblems(project, result, 'zones'),
    ...say(`Over ${MOST_VEHICLES} vehicles needed, no estimate`, named(({ cases }) => cases.some((one) => Object.values(one).some(({ vehicles }) => vehicles === null)))),
    ...say(`Under ${whole(100 * least)}% of typical trips served`, named(({ cases }) => Object.values(cases[1] ?? {}).some(({ served }) => served !== undefined && served < least))),
    ...say('No residents or jobs', output?.counts.residents.value === null ? [] : named(({ residents, jobs }) => !residents.value && !jobs.value)),
    ...say(`Over ${LARGE_SQ_MI} sq mi, fewer trips per hour are likely`, named(({ sqMi }) => sqMi > LARGE_SQ_MI)),
    ...(output && output.counts.jobs.value === null && output.counts.residents.value !== null ? [{ text: 'Trips count residents only' }] : []),
    ...(output?.overlap ? [{ text: 'Zones overlap, trips there count in each' }] : []),
  ]
}
/** Why ADA trips are not known or not there, and what the method suits less. */
function sharingProblems(project: Project, result: ComminglingResult): Fixable[] {
  const { inputs: { zones, adaTrips }, output } = result
  const isUnknown = agencyOf(project.study).trips === null && adaTrips === undefined
  const days = Object.values(output?.days ?? {})
  return [
    ...(zones.length ? [] : [{ text: 'No zone chosen' }]),
    ...serviceProblems(project, result, 'zone'),
    ...(isUnknown && !output ? [{ text: 'Paratransit trips per year needed', fixes: ['agency'] as const }] : []),
    ...(days.some(({ apart, shared }) => apart.vehicles === null || shared.vehicles === null) ? [{ text: `Over ${MOST_VEHICLES} vehicles needed, no estimate` }] : []),
    ...(output && output.counts.residents.value === 0 && !output.counts.jobs.value ? [{ text: 'No residents or jobs' }] : []),
    ...(days.length && !days.some((one) => one.adaTrips > 0) ? [{ text: output!.required || adaTrips !== undefined ? 'No ADA trips inside the zone' : 'Nothing in the zone requires paratransit today' }] : []),
    ...(output && adaTrips === undefined && output.required > 0 && output.required < 0.995 ? [{ text: 'Part of the zone is outside the ADA area' }] : []),
    ...(output && adaTrips === undefined ? basisProblems(project, output) : []),
    ...(output && output.zone.sqMi > LARGE_SQ_MI ? [{ text: `Over ${LARGE_SQ_MI} sq mi, fewer trips per hour are likely` }] : []),
    ...(output && output.counts.jobs.value === null && output.counts.residents.value !== null ? [{ text: 'Trips count residents only' }] : []),
  ]
}
/** What connections are missing, or cannot tell apart. */
function flowProblems(project: Project, { inputs: { show, areaId, between, split: _, ...inputs }, output }: FlowsResult): Fixable[] {
  const isConnected = show === 'connections'
  return [
    ...((isConnected ? between?.length : areaId) ? [] : [{ text: 'No location chosen' }]),
    ...(hasTrips({ ...(show && { show }), ...inputs }) && !hasRoutes(project) ? [{ text: 'No transit routes' }] : []),
    ...(isConnections(output) && output.overlap ? [{ text: 'Locations overlap, commutes there count in each' }] : []),
  ]
}
/** What is wrong with a result. */
export function resultProblems(project: Project, result: Result, problem: ResultProblem | null): Fixable[] {
  const far = namesOf(project, result.output && 'far' in result.output ? result.output.far ?? [] : [])
  return [
    ...(problem ? [PROBLEMS[problem]] : []),
    ...(far.length ? [{ text: `No street near ${far.length > 3 ? `${far.slice(0, 3).join(', ')} and ${far.length - 3} more` : far.join(', ')}, straight line used` }] : []),
    ...nearProblems(null, countsOf(result)).map(({ text, canRetry }) => ({ text, ...(canRetry && { fixes: ['retry'] as const }) })),
    ...missingFrom(project, result),
    ...(result.kind === 'reach' || result.kind === 'times' ? rideProblems(project, result) : []),
    ...(result.kind === 'areaProfile' ? periodProblems(result) : []),
    ...(result.kind === 'adaArea' ? corridorProblems(project, result) : []),
    ...(result.kind === 'paratransit' ? paratransitProblems(project, result) : []),
    ...(result.kind === 'microtransit' ? zoneProblems(project, result) : []),
    ...(result.kind === 'commingling' ? sharingProblems(project, result) : []),
    ...(result.kind === 'flows' ? flowProblems(project, result) : []),
    ...(result.kind === 'flows' && !isConnections(result.output) && result.inputs.show !== 'home' && result.output?.fromHome.problem === 'failed' ? [{ text: 'Survey figures could not be loaded', fixes: ['retry'] as const }] : []),
    ...(result.kind === 'demand' || result.kind === 'times' ? geographyProblems(result) : []),
    ...(result.kind === 'ridership' && result.output ? doubtsAbout(project, ridersFor(project, result)) : []),
  ]
}
