// The only interface text that may be a full sentence: a number is wrong, incomplete or out of date, or an action failed.
// Everything else is a name, a value or a short label.
import type { Unread } from '../data/openFile.ts'
import type { FeedFigures } from '../engines/gtfs/figures.ts'
import type { FeedProblem } from '../engines/gtfs/health.ts'
import type { Counts } from '../engines/people.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import { routeShown, stopShown } from '../feeds.ts'
import { itemOf, nameOf } from '../project/items.ts'
import { countedIn } from '../project/riders.ts'
import type { FeedSource, Project, Result, TransitRoute } from '../project/types.ts'
import type { ResultProblem } from '../results.ts'
import { ridersFor, type Doubt, type RiderEstimate } from '../ridership.ts'

/** Of those without a match, how many are named. */
const MOST_NAMES = 8
const fewOf = (names: readonly string[]) => `${names.slice(0, MOST_NAMES).join(', ')}${names.length > MOST_NAMES ? ` and ${(names.length - MOST_NAMES).toLocaleString('en-US')} more` : ''}`
export const routeNames = (routes: readonly TransitRoute[]): string => fewOf(routes.map(nameOf))
export const warnings = {
  notSaved: 'Not saved',
  updated: 'App was updated',
  outOfDate: 'Out of date',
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
  noBoundary: 'Boundary not found',
  copyFailed: 'Copy failed',
  refreshFailed: 'Refresh failed',
  placesFailed: 'Places could not be loaded',
  noneHere: (names: readonly string[]) => `None here: ${fewOf(names)}`,
  tooLarge: 'Area is too large',
  timetablesFailed: 'Timetables could not be loaded',
  noTimetables: 'No timetables here',
  downloadFailed: 'Download failed',
} as const

/** Why a file could not be read. */
export function unreadText({ name, problem }: Unread): string {
  switch (problem) {
    case 'projection': return `Unknown projection in ${name}`
    case 'empty': return `No shapes in ${name}`
    case 'newer': return `${name} is from a newer version`
    case 'damaged': return `${name} is damaged`
    case 'noAreas': return `Census areas in ${name} could not be loaded`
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
  if (area === 'tooLarge') found.push({ text: PROBLEMS.tooLarge })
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

const PROBLEMS: Record<ResultProblem, string> = {
  streets: 'Streets could not be loaded',
  failed: 'Census data could not be loaded',
  tooLarge: warnings.tooLarge,
  feed: 'Transit feed is missing',
  forecast: 'Forecast is missing',
  crashed: 'Calculation failed',
  stopped: warnings.outOfDate,
  updated: warnings.updated,
}
/** The counts that a result's figures are part of. */
export function countsOf({ kind, output }: Result): Counts | null {
  if (!output) return null
  switch (kind) {
    case 'coverage': return output.whole ?? output.near.at(-1)!
    case 'reach': return output.times.at(-1) ?? null
    case 'areaProfile': case 'demand': case 'routeScores': case 'ridership': case 'times': return output.counts
    case 'equity': return { residents: output.residents, jobs: { value: 0, years: [], areas: 0 } }
    default: return null
  }
}
const DOUBTS: { id: Doubt; text: string }[] = [
  { id: 'none', text: 'No weekday riders' }, { id: 'idle', text: 'Riders without weekday trips' }, { id: 'few', text: 'Too few transit routes with riders' }, { id: 'large', text: 'Over twice or under half the trips' },
  { id: 'mixed', text: 'Loops and other transit routes compared' }, { id: 'far', text: 'Few similar transit routes' },
]
/** What makes estimates of riders less sure than their range says, or impossible. */
const doubtsAbout = (project: Project, found: readonly RiderEstimate[]) => (countedIn(project).length ? DOUBTS : DOUBTS.slice(0, 1)).flatMap(({ id, text }, _, { length }) => {
  // Without any count, that is all there is to say.
  const names = found.filter(({ doubts }) => length === 1 || doubts.includes(id)).flatMap(({ existing, proposed }) => { const route = routeShown(project, proposed ?? existing!); return route ? [route.number || route.name] : [] })
  if (!names.length) return []
  return [{ text: names.length < found.length ? `${text}: ${fewOf(names)}` : text, ...((id === 'none' || id === 'few') && { action: 'Add', opens: 'counts' as const }) }]
})
/** What is wrong with a result. `action` works it out again. */
export function resultProblems(project: Project, result: Result, problem: ResultProblem | null): { text: string; action?: string; opens?: 'counts' | 'app' }[] {
  const far = (result.output && 'far' in result.output ? result.output.far : []).flatMap((id) => { const item = itemOf(project, id); return item ? [nameOf(item)] : stopShown(project, id)?.name ?? [] })
  return [
    ...(problem ? [{ text: PROBLEMS[problem], ...(problem !== 'tooLarge' && (problem === 'updated' ? { action: 'Reload', opens: 'app' as const } : { action: problem === 'stopped' ? 'Update' : 'Retry' })) }] : []),
    ...(far.length ? [{ text: `No street near ${far.length > 3 ? `${far.slice(0, 3).join(', ')} and ${far.length - 3} more` : far.join(', ')}, straight line used` }] : []),
    // One that failed is asked for again, since it is not kept.
    ...nearProblems(null, countsOf(result)).map(({ text, canRetry }) => ({ text, ...(canRetry && { action: 'Retry' }) })),
    ...(result.kind === 'ridership' && result.output ? doubtsAbout(project, ridersFor(project, result)) : []),
  ]
}
