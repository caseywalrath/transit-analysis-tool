// Timetables that transit agencies publish, listed by the Mobility Database with a copy of each. Runs in the worker.
import { strFromU8 } from 'fflate'
import { find } from '../engines/find.ts'
import { parseCSV } from '../engines/gtfs/csv.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import { keep, readKept } from './cache.ts'
import { FetchError, fetchBytes, fetchText } from './fetchJson.ts'
import { readZipParts } from './zipParts.ts'

const LIST = 'https://files.mobilitydatabase.org/feeds_v2.csv'
const DAY_MS = 24 * 3600 * 1000

export interface Listed {
  id: string
  agency: string
  /** Of one of several by the same agency. */
  name: string
  url: string
  license: string
  box: Box
}

let reading: Promise<Listed[]> | null = null
async function read(): Promise<Listed[]> {
  const kept = await readKept<Listed[]>('timetables')
  if (kept && Date.now() - kept.at < DAY_MS) return kept.value
  try {
    const listed = listedIn(await fetchText(LIST, { timeoutMs: 60_000 }))
    void keep('timetables', listed)
    return listed
  } catch (error) {
    if (kept) return kept.value
    throw error
  }
}

const CORNERS = ['minimum_longitude', 'minimum_latitude', 'maximum_longitude', 'maximum_latitude'].map((corner) => `location.bounding_box.${corner}`)
export function listedIn(text: string): Listed[] {
  const { rows } = parseCSV(text)
  return rows.flatMap((row): Listed[] => {
    const box = CORNERS.map((corner) => (row[corner] ? Number(row[corner]) : NaN)) as Box
    const { id = '', provider: agency = '', name = '', 'urls.latest': url = '', 'urls.license': license = '' } = row
    // Some have stops at 0, 0, so their box says nothing.
    const isPlaced = box.every((corner) => Number.isFinite(corner) && corner !== 0)
    return row.data_type === 'gtfs' && row.status === 'active' && url && isPlaced ? [{ id, agency, name, url, license: /^https?:\/\//.test(license) ? license : '', box }] : []
  })
}

/** How much of two boxes together is in both, so that those about the size of what is on the map come first. */
function likeness([w, s, e, n]: Box, [west, south, east, north]: Box): number {
  const [wide, high] = [Math.min(e, east) - Math.max(w, west), Math.min(n, north) - Math.max(s, south)]
  if (wide < 0 || high < 0) return -1
  const both = wide * high
  return both / ((e - w) * (n - s) + (east - west) * (north - south) - both || 1)
}
export const listedNear = (all: readonly Listed[], box: Box): Listed[] =>
  all.map((one) => ({ one, like: likeness(one.box, box) })).filter(({ like }) => like >= 0).sort((a, b) => b.like - a.like || a.one.agency.localeCompare(b.one.agency)).map(({ one }) => one)

/** Those with stops around some place. Null when the list could not be loaded. */
export const timetablesNear = ({ box }: { box: Box }): Promise<Listed[] | null> => fromList((all) => listedNear(all, box))
/** More than this say that the text means none of them. */
const MOST_NAMED = 50
export const listedNamed = (all: readonly Listed[], text: string): Listed[] => find(all.map((one) => ({ id: one.id, name: one.agency, part: one.name, one })), text).slice(0, MOST_NAMED).map(({ one }) => one)
/** Those of agencies with some name. The whole list is here, so nobody is sent the text. Null when the list could not be loaded. */
export const timetablesNamed = ({ text }: { text: string }): Promise<Listed[] | null> => fromList((all) => listedNamed(all, text))
async function fromList(pick: (all: Listed[]) => Listed[]): Promise<Listed[] | null> {
  reading ??= read()
  try {
    return pick(await reading)
  } catch (error) {
    reading = null
    if (error instanceof FetchError) return null
    throw error
  }
}

/** A calendar larger than this takes too long for a date in a list. */
const MOST = 1.5 * 1024 * 1024
/** The last day in a timetable, as YYYYMMDD. Null when that is not known. */
export async function timetableEnd({ url }: Pick<Listed, 'url'>): Promise<string | null> {
  try {
    const files = await readZipParts(url, ['calendar.txt', 'calendar_dates.txt'], MOST)
    return lastDate(Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)])))
  } catch {
    return null
  }
}
export function lastDate(files: Record<string, string>): string | null {
  const dates = [
    ...parseCSV(files['calendar.txt'] ?? '').rows.map((row) => row.end_date),
    ...parseCSV(files['calendar_dates.txt'] ?? '').rows.map((row) => row.date),
  ].filter((date): date is string => /^\d{8}$/.test(date ?? ''))
  return dates.reduce<string | null>((last, date) => (last && last > date ? last : date), null)
}

/** Null when it could not be downloaded. */
export async function downloadTimetable({ url }: Pick<Listed, 'url'>): Promise<Blob | null> {
  try {
    return new Blob([await fetchBytes(url, { timeoutMs: 5 * 60_000 }) as BlobPart])
  } catch (error) {
    if (error instanceof FetchError) return null
    throw error
  }
}
