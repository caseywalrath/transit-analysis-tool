// Transit feeds. Reading one takes seconds, so they stay open while there is room. Runs in the worker.
import { strFromU8, unzipSync } from 'fflate'
import { dateRange, DAY_TYPES } from '../engines/gtfs/calendar.ts'
import { copyPlan, type CopyPlan, type Dates } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import { routePaths } from '../engines/gtfs/drawing.ts'
import { NOT_FOR_RIDERS, readFeed as parseFeed, type Feed } from '../engines/gtfs/feed.ts'
import { feedFigures as figuresOf, type FeedFigures } from '../engines/gtfs/figures.ts'
import { feedProblems, type FeedProblem } from '../engines/gtfs/health.ts'
import { routeLabels, stopLabels } from '../engines/gtfs/names.ts'
import { timetableOf, type Timetable } from '../engines/gtfs/timetable.ts'
import { busiestDate, hasCoords } from '../engines/gtfs/trips.ts'
import type { LngLat } from '../engines/paths.ts'
import { modeOfType } from '../project/modes.ts'
import type { Id, Mode } from '../project/types.ts'
import { openDatabase } from '../storage.ts'
import { keep, readKept } from './cache.ts'
import type { Tools } from './near.ts'
import { createShelf } from './shelf.ts'

export interface FeedTools extends Tools { progress: (share: number) => void }

export interface FeedRoute { id: string; number: string; name: string; mode: Mode; /** Null when the feed gives none. */ color: string | null; paths: LngLat[][] }
export interface FeedStop { id: string; name: string; code: string; at: LngLat; /** Places in the list of transit routes. */ routes: number[] }
/** What the page needs of a feed, whatever the dates. */
export interface FeedDrawing {
  agencyNames: string[]
  agency: { name: string; url: string; timezone: string } | null
  /** The first and last date in it, as YYYYMMDD. */
  range: { start: string; end: string } | null
  /** Of each type of day, the date with the most trips. */
  busiest: Dates
  problems: { problem: FeedProblem; count: number }[]
  /** In the order riders list them. Those that never run are left out. */
  routes: FeedRoute[]
  /** Those that trips stop at. */
  stops: FeedStop[]
}

const files = openDatabase('files', ['files'])
/** A stop time takes about 21 bytes, and a row of the other tables or a trip about 400. */
const opened = createShelf<Feed | null>('feed', ({ st, trips, tables, shapes }) =>
  21 * st.rowCount + 400 * (trips.length + Object.values(tables).reduce((sum, { rows }) => sum + rows.length, 0)) + [...shapes.values()].reduce((sum, { byteLength }) => sum + byteLength, 0))
/** Who wants to know how far the reading of each feed is. */
const following = new Map<Id, Set<(share: number) => void>>()
/** Lets go of the feeds that a project no longer has. */
export const releaseFeeds = ({ used }: { used: readonly Id[] }): void => opened.keepOnly(new Set(used))

/** Null when the file is missing or holds no timetable. Whoever asks while it is being read waits for the same one. */
export async function feedOf(fileId: Id, { pause, progress }: Partial<FeedTools> = {}): Promise<Feed | null> {
  const feed = opened.take(fileId, () => open(fileId, (share) => { for (const each of following.get(fileId) ?? []) each(share) }))
  const follow = following.get(fileId) ?? new Set()
  if (progress) following.set(fileId, follow.add(progress))
  try {
    const found = await feed
    await pause?.()
    return found
  } finally {
    if (progress) follow.delete(progress)
    if (!follow.size) following.delete(fileId)
  }
}

const TABLES = new Set(['agency', 'stops', 'routes', 'trips', 'stop_times', 'calendar', 'calendar_dates', 'frequencies', 'shapes', 'feed_info'].map((name) => `${name}.txt`))
async function open(fileId: Id, onProgress: (share: number) => void): Promise<Feed | null> {
  const file = await files.get<Blob | ArrayBuffer>('files', fileId)
  if (!file) return null
  const texts = textsIn(new Uint8Array(file instanceof ArrayBuffer ? file : await file.arrayBuffer()))
  if (!texts) return null
  let resumed = performance.now()
  // Not the pause of whoever asked first: others may wait for the same feed after that one was canceled.
  const pause = async () => {
    if (performance.now() - resumed < 40) return
    await new Promise((resolve) => setTimeout(resolve))
    resumed = performance.now()
  }
  const feed = await parseFeed(texts, { pause, onProgress })
  return feed.trips.length && feed.st.rowCount ? feed : null
}
/** The tables beside stop_times.txt, wherever that is in the ZIP. */
export function textsIn(zip: Uint8Array): Record<string, string> | null {
  try {
    let folder: string | null = null
    unzipSync(zip, { filter: ({ name }) => { const found = timesIn(name); if (found !== null && (folder === null || found.length < folder.length)) folder = found; return false } })
    if (folder === null) return null
    const start: string = folder
    const isTable = (name: string) => name.startsWith(start) && TABLES.has(name.slice(start.length).toLowerCase())
    return Object.fromEntries(Object.entries(unzipSync(zip, { filter: ({ name }) => isTable(name) })).map(([name, bytes]) => [name.slice(start.length).toLowerCase(), strFromU8(bytes)]))
  } catch {
    return null
  }
}
/** The folder of a feed's timetable, or null for another file. */
export const timesIn = (name: string): string | null => (/^(?!.*(?:^|\/)__MACOSX\/)(.*\/)?stop_times\.txt$/i.exec(name) ? name.slice(0, -'stop_times.txt'.length) : null)

/** Raised when what is kept of a feed changes. */
const KEPT = 3
/** What the map, the list and the table need of a feed. Null when it cannot be read. */
export async function readFeed({ fileId }: { fileId: Id }, tools: FeedTools): Promise<FeedDrawing | null> {
  const key = `feed:${fileId}:${KEPT}`
  const kept = await readKept<FeedDrawing>(key)
  if (kept) return kept.value
  const feed = await feedOf(fileId, { pause: tools.pause, progress: (share) => tools.progress(share * 0.7) })
  if (!feed) return null
  const drawing = await drawingOf(feed, tools)
  tools.progress(1)
  void keep(key, drawing)
  return drawing
}

export async function drawingOf(feed: Feed, { pause }: Pick<FeedTools, 'pause'>): Promise<FeedDrawing> {
  const paths = await routePaths(feed, pause)
  const labels = routeLabels(feed).filter(({ id }) => paths.has(id))
  const place = new Map(labels.map(({ id }, i) => [id, i]))
  const serving = new Map<string, Set<number>>()
  for (const { routeId, ti } of feed.trips) {
    const route = place.get(routeId)
    if (route === undefined || ti < 0) continue
    for (let row = feed.st.tripStart[ti]!; row < feed.st.tripStart[ti + 1]!; row++) {
      if (feed.st.not[row] === NOT_FOR_RIDERS) continue
      const stopId = feed.st.stopIds[feed.st.stop[row]!]!
      let own = serving.get(stopId)
      if (!own) serving.set(stopId, (own = new Set()))
      own.add(route)
    }
  }
  await pause()
  const names = stopLabels(feed)
  const [agency] = feed.tables['agency.txt']?.rows ?? []
  const busiest: Dates = { weekday: null, saturday: null, sunday: null }
  for (const day of DAY_TYPES) { busiest[day] = busiestDate(feed, day); await pause() }
  const range = dateRange(feed)
  return {
    agencyNames: (feed.tables['agency.txt']?.rows ?? []).map((row) => field(row, 'agency_name')).filter(Boolean),
    agency: agency ? { name: field(agency, 'agency_name'), url: field(agency, 'agency_url'), timezone: field(agency, 'agency_timezone') } : null,
    range: range && { start: range.start, end: range.end },
    busiest,
    problems: feedProblems(feed),
    routes: labels.map(({ id, number, name, type, color }) => ({ id, number, name, mode: modeOfType(type), color, paths: paths.get(id)! })),
    stops: [...serving].flatMap(([id, routes]): FeedStop[] => {
      const stop = feed.stops.get(id)
      return hasCoords(stop) ? [{ id, name: names.get(id)?.name || id, code: names.get(id)?.code ?? '', at: [stop.lon, stop.lat], routes: [...routes].sort((a, b) => a - b) }] : []
    }),
  }
}

/** The timetable of one of its transit routes on a date. Null when the feed cannot be read. */
export async function feedTimetable({ fileId, date, routeId }: { fileId: Id; date: string; routeId: string }, tools: FeedTools): Promise<Timetable | null> {
  const feed = await feedOf(fileId, tools)
  return feed && timetableOf(feed, date, routeId)
}

export interface OnDates { fileId: Id; dates: Dates; /** When each part of the day starts, in minutes. */ parts: number[] }
/** Its transit routes and stops on the dates that stand for each type of day. */
export async function feedFigures({ fileId, dates, parts, layoverShare }: OnDates & { layoverShare: number }, tools: FeedTools): Promise<FeedFigures | null> {
  const [key, asked] = [`feedFigures:${fileId}`, JSON.stringify([KEPT, dates, parts, { layoverShare }])]
  const kept = await readKept<{ asked: string; figures: FeedFigures }>(key)
  if (kept?.value.asked === asked) return kept.value.figures
  const feed = await feedOf(fileId, tools)
  if (!feed) return null
  const figures = await figuresOf(feed, dates, parts, layoverShare, tools.pause)
  void keep(key, { asked, figures })
  return figures
}

/** One of its transit routes, ready to be drawn. */
export async function copyRoute({ fileId, routeId, dates, parts }: OnDates & { routeId: string }, tools: FeedTools): Promise<CopyPlan | null> {
  const feed = await feedOf(fileId, tools)
  return feed && copyPlan(feed, routeId, dates, parts)
}
