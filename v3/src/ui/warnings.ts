// The only interface text that may be a full sentence: a number is wrong, incomplete or out of date, or an action failed.
// Everything else is a name, a value or a short label.
import type { Counts } from '../data/near.ts'
import type { Unread } from '../data/openFile.ts'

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

/** What is wrong with the figures around a site. */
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
  if (jobs.problem === 'years') found.push({ text: `Jobs are from ${jobs.years!.join(' and ')}` })
  return found
}
