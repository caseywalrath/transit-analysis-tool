// The only interface text that may be a full sentence: a number is wrong, incomplete or out of date, or an action failed.
// Everything else is a name, a value or a short label.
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
