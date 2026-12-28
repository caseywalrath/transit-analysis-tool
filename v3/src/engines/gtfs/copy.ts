// A feed's transit route as one that can be drawn and edited: its paths, stops, and a schedule with the same trips.
import { type Band, DAY_END, DAY_START, type DayType, DAY_TYPES, DAYS_A_WEEK, type Schedule, tripsIn } from '../schedule.ts'
import { distFt, lengthMi, simplify, type LngLat } from '../paths.ts'
import { along } from '../stopPlacing.ts'
import { median } from './bands.ts'
import { shapePath, stopPath } from './drawing.ts'
import { NO_BOARDING, type Feed, type Trip } from './feed.ts'
import { stopLabels } from './names.ts'
import { filteredEntries, riderRows, stopAt, tripStopIds } from './trips.ts'

const DAY = 1440
/** The longest time between trips that a schedule can say. */
const MOST = 240
const EDGE = 5
/** Between trips. Those a timetable would use are tried first. */
const USUAL = [1, 2, 3, 4, 5, 6, 8, 10, 12, ...Array.from({ length: 46 }, (_, i) => 15 + 5 * i)]
/** Departures of two neighboring parts of the day are one period when their usual times apart differ by less than this share. */
const ALIKE = 0.1
/** The same for a part of the day with a single trip, which has no usual time apart. */
const NEAR = 0.5
/** Without a trip for this long, and this many times longer than usual that day, a transit route is not running. */
const BREAK = { minutes: 120, times: 2.5 }

/** A period with the times trips leave in it, all in minutes. */
export interface Run { times: number[]; from: number; to: number }
const usual = ({ times }: Run) => median(times.slice(1).map((time, i) => time - times[i]!))
const apart = ({ times, from, to }: Run) => usual({ times, from, to }) ?? to - from

/** Minutes between trips that make exactly `trips` of them in `length` minutes, as near to `wanted` as possible. */
function everyFor(length: number, trips: number, wanted: number): number {
  const [low, high] = [length / trips, trips > 1 ? length / (trips - 1) : Infinity]
  const fits = (every: number) => every >= low - 1e-9 && every < high - 1e-9 && every <= MOST && tripsIn({ from: 0, to: length, everyMin: every }) === trips
  const nearest = (choices: number[]) => choices.filter(fits).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0]
  const whole = nearest(USUAL) ?? nearest(Array.from({ length: MOST }, (_, i) => i + 1))
  if (whole) return whole
  for (const scale of [10, 100, 1000]) {
    const every = Math.ceil(low * scale) / scale
    if (fits(every)) return every
  }
  return low
}

/** Minutes that a trip may be off and still run evenly, as with one every 7 or 8 minutes. */
const EVEN = 1
/** Trips that run evenly keep their frequency, in the longest period that has as many of them. */
function evenBand({ times, from, to }: Run): Band | null {
  const [first, trips] = [times[0]!, times.length]
  const everyMin = Math.round((times.at(-1)! - first) / (trips - 1) * 2) / 2
  if (!(everyMin > 0 && everyMin <= MOST) || times.some((time, i) => Math.abs(time - first - i * everyMin) > EVEN)) return null
  const start = Math.floor(first)
  const periods = [{ from, to }, { from: floor(first), to }, { from: start, to }, { from: start, to: Math.floor(start + trips * everyMin) }]
  return periods.map((period) => ({ ...period, everyMin })).find((band) => band.from >= from && band.to <= to && tripsIn(band) === trips) ?? null
}

/** A stretch of trips too far apart to describe is cut at its longest gap. */
function cut(run: Run): Run[] {
  const { times, from, to } = run
  if ((to - from) / times.length <= MOST) return [run]
  if (times.length === 1) return [{ times, from: floor(times[0]!), to: Math.min(to, floor(times[0]!) + EDGE) }]
  let at = 1
  for (let i = 2; i < times.length; i++) if (times[i]! - times[i - 1]! > times[at]! - times[at - 1]!) at = i
  return [{ times: times.slice(0, at), from, to: end(times[at - 1]!) }, { times: times.slice(at), from: floor(times[at]!), to }].flatMap(cut)
}
const floor = (minutes: number) => Math.floor(minutes / EDGE) * EDGE
/** Just after the last trip. */
const end = (minutes: number) => floor(minutes) + EDGE

/** Between two periods, the change comes where the times between trips say it does rather than at the part of the day. */
function meet(before: Run, after: Run): void {
  const [a, b] = [usual(before), usual(after)]
  if (before.to !== after.from || a === null || b === null) return
  const times = [...before.times, ...after.times]
  const off = (i: number, wanted: number) => Math.abs(Math.log(Math.max(1, times[i + 1]! - times[i]!) / Math.max(1, wanted)))
  // How far the trips are from both frequencies when the second starts with trip i, compared with the first trip.
  const costs = [0]
  for (let i = 0; i < times.length - 1; i++) costs.push(costs[i]! + off(i, a) - off(i, b))
  let best = before.times.length
  for (let i = 1; i < times.length; i++) if (costs[i]! < costs[best]! - 1e-9 && floor(times[i]!) > times[i - 1]!) best = i
  if (best === before.times.length) return
  before.times = times.slice(0, best)
  after.times = times.slice(best)
  before.to = after.from = floor(times[best]!)
}

/** Departures (in seconds) by period, one for each part of the day, or one for several that run alike. Parts are when they start, in minutes. */
export function runsOf(departures: readonly number[], parts: readonly number[]): Run[] {
  const times = departures.map((seconds) => {
    const minutes = seconds / 60
    return minutes < DAY_START ? minutes + DAY : minutes >= DAY_END ? Math.max(DAY_START, minutes - DAY) : minutes
  }).sort((a, b) => a - b)
  const often = median(times.slice(1).map((time, i) => time - times[i]!)) ?? 0
  const isBreak = (before: number | undefined, after: number | undefined) =>
    before !== undefined && after !== undefined && after - before >= BREAK.minutes && after - before > BREAK.times * often
  const edges = [DAY_START, ...new Set(parts.flatMap((start) => [start, start + DAY]).filter((start) => start > DAY_START && start < DAY_END).sort((a, b) => a - b)), DAY_END]
  const runs: Run[] = []
  edges.slice(0, -1).forEach((from, i) => {
    const to = edges[i + 1]!
    const own = times.filter((time) => time >= from && time < to)
    let first = 0
    own.forEach((time, at) => {
      if (at < own.length - 1 && !isBreak(time, own[at + 1])) return
      const before = first ? own[first - 1] : runs.at(-1)?.times.at(-1)
      const after = own[at + 1] ?? times.find((other) => other >= to)
      runs.push({ times: own.slice(first, at + 1), from: isBreak(before, own[first]) ? floor(own[first]!) : from, to: isBreak(time, after) ? end(time) : to })
      first = at + 1
    })
  })
  // Beside a part without trips, a period starts and ends with them.
  const tight = runs.map((run, i): Run => ({
    times: run.times,
    from: runs[i - 1]?.to === run.from ? run.from : Math.max(run.from, floor(run.times[0]!)),
    to: runs[i + 1]?.from === run.to ? run.to : Math.min(run.to, end(run.times.at(-1)!)),
  }))
  const joined: Run[] = []
  for (const run of tight) {
    const last = joined.at(-1)
    // A single trip is as far apart as it is from the one beside it.
    const gap = last ? run.times[0]! - last.times.at(-1)! : 0
    const [a, b] = [(last && usual(last)) ?? gap, usual(run) ?? gap]
    const single = !!last && (run.times.length < 2 || last.times.length < 2)
    if (last && last.to === run.from && Math.abs(a - b) <= (single ? NEAR : ALIKE) * Math.min(a, b)) joined[joined.length - 1] = { times: [...last.times, ...run.times], from: last.from, to: run.to }
    else joined.push(run)
  }
  for (let i = 1; i < joined.length; i++) meet(joined[i - 1]!, joined[i]!)
  return joined.flatMap(cut)
}
/** The same as a schedule, with exactly as many trips as there are departures. */
export const bandsOf = (departures: readonly number[], parts: readonly number[]): Band[] =>
  runsOf(departures, parts).map((run) => evenBand(run) ?? ({ from: run.from, to: run.to, everyMin: everyFor(run.to - run.from, run.times.length, apart(run)) }))

export type Dates = Record<DayType, string | null>
export interface CopiedPattern {
  /** Position in the plan's drawings. */
  drawing: number
  /** Where it starts and ends when that is only part of the drawing. */
  from?: string
  to?: string
  stopIds: string[]
  schedule: Schedule
  runMinutes: number
  /** Every shape of the feed that these trips have. */
  shapeIds: string[]
}
export interface CopyPlan {
  /** One way, or there and back. The pattern with the most trips first. */
  directions: CopiedPattern[][]
  drawings: LngLat[][]
  stops: { id: string; name: string; code: string; at: LngLat }[]
}

/** The trips one way that make the same stops. Those where riders can neither get on nor off are left out. */
export interface Way {
  stopIds: string[]
  /** The row of one of them in the feed's trips. */
  ti: number
  days: Record<DayType, Trip[]>
  shapes: Map<string, number>
  /** Over a week. */
  trips: number
}
/** Trips of a transit route by the stops they make, each way by itself. Without directions in the feed, by where they end. */
export function waysIn(feed: Feed, routeId: string, dates: Dates): Way[][] {
  const found = new Map<string, Way & { directionId: string }>()
  for (const day of DAY_TYPES) {
    const date = dates[day]
    if (!date) continue
    for (const { ti, trip } of filteredEntries(feed, date, { routeIds: [routeId] })) {
      const stopIds = riderRows(feed, ti).map((row) => stopAt(feed, row))
      if (!stopIds.length) continue
      const key = `${trip.directionId}|${stopIds.join('\u0001')}`
      let one = found.get(key)
      if (!one) found.set(key, (one = { directionId: trip.directionId, stopIds, ti, days: { weekday: [], saturday: [], sunday: [] }, shapes: new Map(), trips: 0 }))
      one.days[day].push(trip)
      one.trips += DAYS_A_WEEK[day]
      one.shapes.set(trip.shapeId, (one.shapes.get(trip.shapeId) ?? 0) + DAYS_A_WEEK[day])
    }
  }
  const all = [...found.values()].sort((a, b) => b.trips - a.trips || b.stopIds.length - a.stopIds.length || (a.stopIds.join() < b.stopIds.join() ? -1 : 1))
  if (!all.length) return []
  const isSaid = all.every(({ directionId }) => directionId === '0' || directionId === '1')
  const ends = ({ stopIds }: Way) => stopPath(feed, [stopIds[0]!, stopIds.at(-1)!])
  const [out, back] = ends(all[0]!)
  const goesBack = (one: Way & { directionId: string }) => {
    if (isSaid) return one.directionId === '1'
    const [from, to] = ends(one)
    return !!(out && back && from && to) && distFt(from, back) + distFt(to, out) < distFt(from, out) + distFt(to, back)
  }
  return [all.filter((one) => !goesBack(one)), all.filter(goesBack)].filter((way) => way.length)
}

/** Trips of a way, those together where riders cannot get on at the same stops. The last stop is never one of them. */
export function byBoarding(feed: Feed, trips: readonly Trip[]): { trips: Trip[]; closed?: ReadonlySet<string> }[] {
  if (!feed.st.isRestricted) return trips.length ? [{ trips: [...trips] }] : []
  const found = new Map<string, { trips: Trip[]; closed?: ReadonlySet<string> }>()
  for (const trip of trips) {
    const rows = riderRows(feed, feed.tripsById.get(trip.templateId ?? trip.tripId)!.ti).slice(0, -1)
    const isOpen = (row: number) => !(feed.st.not[row]! & NO_BOARDING)
    // A loop can pass a stop twice, and riders may get on only once.
    const open = new Set(rows.filter(isOpen).map((row) => stopAt(feed, row)))
    const closed = rows.filter((row) => !isOpen(row)).map((row) => stopAt(feed, row)).filter((id) => !open.has(id))
    const key = closed.join('\u0001')
    const one = found.get(key)
    if (one) one.trips.push(trip)
    else found.set(key, { trips: [trip], ...(closed.length && { closed: new Set(closed) }) })
  }
  return [...found.values()]
}

/** What its trips take on average over a week, so that a year's hours come out like the timetable's. */
export const minutesOf = ({ days }: Way) => {
  let [seconds, trips] = [0, 0]
  for (const day of DAY_TYPES) for (const { start, end: last } of days[day]) if (last > start) {
    seconds += (last - start) * DAYS_A_WEEK[day]
    trips += DAYS_A_WEEK[day]
  }
  return Math.round(seconds / Math.max(1, trips) / 6) / 10
}
const scheduleFrom = ({ days }: Way, parts: readonly number[]): Schedule => {
  const [weekday, saturday, sunday] = DAY_TYPES.map((day) => bandsOf(days[day].map(({ start }) => start), parts)) as [Band[], Band[], Band[]]
  const isSame = sunday.length > 0 && JSON.stringify(saturday) === JSON.stringify(sunday)
  return { weekday, saturday: saturday.length ? saturday : 'none', sunday: isSame ? 'saturday' : sunday.length ? sunday : 'none' }
}

const DETAIL_FT = 10
/** A stretch of a longer pattern's path that is this much longer or shorter than a pattern's own is another way. */
const SAME_LENGTH = 0.05
export function copyPlan(feed: Feed, routeId: string, dates: Dates, parts: readonly number[]): CopyPlan {
  const drawings: LngLat[][] = []
  const known = new Map<string, number>()
  const stops = new Map<string, CopyPlan['stops'][number]>()
  const labels = stopLabels(feed)
  const placeOf = (id: string) => stopPath(feed, [id])[0]

  const directions = waysIn(feed, routeId, dates).map((way) => {
    const made: (CopiedPattern & { path: LngLat[] })[] = []
    // The longest first, so that short turns find the path they are a part of.
    for (const one of [...way].sort((a, b) => b.stopIds.length - a.stopIds.length || way.indexOf(a) - way.indexOf(b))) {
      const stopIds = [...new Set(one.stopIds)].filter(placeOf)
      const [shapeId = ''] = [...one.shapes].filter(([id]) => (feed.shapes.get(id)?.length ?? 0) > 2).sort((a, b) => b[1] - a[1])[0] ?? []
      const path = shapeId ? shapePath(feed, shapeId) : stopPath(feed, tripStopIds(feed, one.ti))
      if (path.length < 2) continue
      const key = shapeId || one.stopIds.join('\u0001')
      const same = made.find(({ drawing }) => drawing === known.get(key))
      const ends = same ? { longer: same, part: endsOn(same.path, same.stopIds, stopIds, placeOf) }
        : known.has(key) ? undefined : made.map((longer) => ({ longer, part: partOf(longer.path, longer.stopIds, stopIds, placeOf, lengthMi(path)) })).find(({ part }) => part)
      if (!ends && !known.has(key)) known.set(key, drawings.push(simplify(path, DETAIL_FT)) - 1)
      const drawing = ends ? ends.longer.drawing : known.get(key)!
      made.push({ drawing, ...ends?.part, stopIds, schedule: scheduleFrom(one, parts), runMinutes: minutesOf(one), shapeIds: [...one.shapes.keys()].filter(Boolean), path: ends?.longer.path ?? path })
      for (const id of stopIds) stops.set(id, { id, name: labels.get(id)?.name ?? '', code: labels.get(id)?.code ?? '', at: placeOf(id)! })
    }
    const order = new Map(way.map(({ stopIds }, i) => [[...new Set(stopIds)].filter(placeOf).join('\u0001'), i]))
    return made.sort((a, b) => order.get(a.stopIds.join('\u0001'))! - order.get(b.stopIds.join('\u0001'))!).map(({ path: _, ...pattern }) => pattern)
  })
  return { directions: directions.filter((patterns) => patterns.length), drawings, stops: [...stops.values()] }
}

/** Where a pattern starts and ends along the path that a longer one follows, when the feed says it is the same. */
function endsOn(path: LngLat[], stopIds: readonly string[], own: readonly string[], placeOf: (id: string) => LngLat | undefined): { from?: string; to?: string } {
  const [first, last] = [own[0]!, own.at(-1)!]
  if (own.length < 2 || along(path, placeOf(last)!).along <= along(path, placeOf(first)!).along) return {}
  return { ...(first !== stopIds[0] && { from: first }), ...(last !== stopIds.at(-1) && { to: last }) }
}
/** Where a pattern starts and ends along a longer one's path, if its stops follow each other there too. */
function partOf(path: LngLat[], stopIds: readonly string[], own: readonly string[], placeOf: (id: string) => LngLat | undefined, miles: number): { from?: string; to?: string } | null {
  const at = stopIds.indexOf(own[0]!)
  if (at < 0 || own.length < 2 || own.some((id, i) => stopIds[at + i] !== id)) return null
  const [first, last] = [own[0]!, own.at(-1)!]
  const [start, stop] = [along(path, placeOf(first)!).along, along(path, placeOf(last)!).along]
  if (stop <= start || Math.abs((stop - start) / 5280 - miles) > SAME_LENGTH * miles) return null
  return { ...(at > 0 && { from: first }), ...(at + own.length < stopIds.length && { to: last }) }
}
