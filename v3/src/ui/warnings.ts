// The only interface text that may be a full sentence: a number is wrong, incomplete or out of date, or an action failed.
// Everything else is a name, a value or a short label.
import type { Unread } from '../data/openFile.ts'
import type { Counts } from '../engines/people.ts'
import { itemOf, nameOf } from '../project/items.ts'
import type { Project, Result } from '../project/types.ts'
import type { ResultProblem } from '../results.ts'

export const warnings = {
  notSaved: 'Not saved',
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
  noRoom: 'No room left in this browser',
  missingFile: 'File is missing',
  exportFailed: 'Export failed',
  noBoundary: 'Boundary not found',
} as const

/** Why a file could not be read. */
export function unreadText({ name, problem }: Unread): string {
  switch (problem) {
    case 'projection': return `Unknown projection in ${name}`
    case 'empty': return `No shapes in ${name}`
    case 'newer': return `${name} is from a newer version`
    case 'damaged': return `${name} is damaged`
    default: return `Cannot read ${name}`
  }
}

/** What is wrong with the figures around points. */
export function nearProblems(area: 'failed' | 'far' | null, counts: Counts | null): { text: string; canRetry?: boolean }[] {
  const found: { text: string; canRetry?: boolean }[] = []
  if (area === 'failed') found.push({ text: 'Streets could not be loaded', canRetry: true })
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
  tooLarge: 'Area is too large',
  crashed: 'Calculation failed',
  stopped: warnings.outOfDate,
}
/** The counts that a result's figures are part of. */
export function countsOf({ kind, output }: Result): Counts | null {
  if (!output) return null
  return kind === 'coverage' ? output.whole ?? output.near : kind === 'reach' ? output.times.at(-1) ?? null : output.counts
}
/** What is wrong with a result. `action` works it out again. */
export function resultProblems(project: Project, result: Result, problem: ResultProblem | null): { text: string; action?: string }[] {
  const far = (result.output?.far ?? []).flatMap((id) => { const item = itemOf(project, id); return item ? [nameOf(item)] : [] })
  return [
    ...(problem ? [{ text: PROBLEMS[problem], ...(problem !== 'tooLarge' && { action: problem === 'stopped' ? 'Update' : 'Retry' }) }] : []),
    ...(far.length ? [{ text: `No street near ${far.length > 3 ? `${far.slice(0, 3).join(', ')} and ${far.length - 3} more` : far.join(', ')}, straight line used` }] : []),
    // One that failed is asked for again, since it is not kept.
    ...nearProblems(null, countsOf(result)).map(({ text, canRetry }) => ({ text, ...(canRetry && { action: 'Retry' }) })),
  ]
}
