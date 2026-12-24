// Hours, vehicles and cost: for a date, a week and a year.
import { onTop } from '../cost.ts'
import { DAYS_A_WEEK } from '../schedule.ts'
import { DAY_TYPES } from './calendar.ts'
import type { DayType } from './calendar.ts'
import type { Feed, Trip } from './feed.ts'
import { dayEntries, routeFilter } from './trips.ts'
import type { RouteOptions } from './trips.ts'

const DEFAULT_LAYOVER_SEC = 600
const DEFAULT_DAY_COUNTS: Record<DayType, number> = { weekday: 255, saturday: 52, sunday: 58 }
const DEFAULT_RATE = 150
const DEFAULT_DEADHEAD_PCT = 15

/** What the figures need of a trip, so drawn proposals' synthetic trips cost the same way as a feed's. */
export type CostTrip = Pick<Trip, 'tripId' | 'routeId' | 'start' | 'end' | 'blockId' | 'generated'>

/** Minutes are per round trip, so each one-way trip takes half. A share is of revenue hours. The current app has a percent of running time. */
export interface Layover {
  mode?: 'minutes' | 'percent' | 'share'
  value?: number
  /** A longer gap means the vehicle went out of use, not that it laid over. */
  maxBlockGapMin?: number
}

export interface DayOptions extends RouteOptions {
  layover?: Layover
  /** Of platform hours. */
  deadheadShare?: number
  /** Of running time, as the current app has it, for when there is no share. */
  deadheadPct?: number
}

export interface YearOptions extends DayOptions {
  dates?: Partial<Record<DayType, string | null>>
  dayCounts?: Partial<Record<DayType, number>>
  rateBasis?: 'revenue' | 'platform'
  /** Cost per hour. */
  rate?: number
  rateOverrides?: Record<string, number>
}

export const routeDaySummary = (feed: Feed, date: string) => {
  const day = dayEntries(feed, date)
  const empty = () => ({ trips: 0, runningSec: 0, firstDep: null as number | null, lastArr: null as number | null })
  const byRoute = new Map<string, ReturnType<typeof empty>>()
  const total = empty()
  const add = (o: ReturnType<typeof empty>, t: Trip) => {
    o.trips++
    o.runningSec += t.end - t.start
    if (o.firstDep === null || t.start < o.firstDep) o.firstDep = t.start
    if (o.lastArr === null || t.end > o.lastArr) o.lastArr = t.end
  }
  for (const { trip } of day.entries) {
    let o = byRoute.get(trip.routeId)
    if (!o) byRoute.set(trip.routeId, (o = empty()))
    add(o, trip)
    add(total, trip)
  }
  const routes = Object.fromEntries([...byRoute.keys()].sort().map((id) => [id, byRoute.get(id)!]))
  return { date, routes, total, invalidTrips: day.invalid.length }
}

type Interval = [number, number]

// Maximum number of overlapping half-open [start, end) intervals and the earliest second it is reached.
const maxOverlap = (intervals: Interval[]) => {
  const events: Interval[] = []
  for (const [start, end] of intervals) {
    if (end <= start) continue
    events.push([start, 1], [end, -1])
  }
  events.sort((p, q) => p[0] - q[0])
  let current = 0
  let peak = 0
  let at: number | null = null
  let i = 0
  while (i < events.length) {
    const t = events[i]![0]
    while (i < events.length && events[i]![0] === t) current += events[i++]![1]
    if (current > peak) {
      peak = current
      at = t
    }
  }
  return { peak, at }
}

// Widens the interval of a block to cover the trip.
const cover = (spans: Map<string, Interval>, key: string, t: CostTrip) => {
  const span = spans.get(key)
  if (!span) {
    spans.set(key, [t.start, t.end])
    return
  }
  if (t.start < span[0]) span[0] = t.start
  if (t.end > span[1]) span[1] = t.end
}

/** Vehicles needed at once, by blocks when any trip has a block_id, otherwise by overlapping trips; both are reported. */
export const peakVehicles = (feed: Feed, date: string, { layoverSec = DEFAULT_LAYOVER_SEC }: { layoverSec?: number } = {}) => {
  const trips = dayEntries(feed, date).entries.map((e) => e.trip)
  const sweep = { ...maxOverlap(trips.map((t) => [t.start, t.end + layoverSec])), layoverSec }
  let block: { peak: number; at: number | null } | null = null
  if (trips.some((t) => t.blockId !== '')) {
    const spans = new Map<string, Interval>()
    // Frequency runs share their template's block_id but are separate vehicles.
    for (const t of trips) cover(spans, t.blockId !== '' && !t.generated ? `b:${t.blockId}` : `t:${t.tripId}`, t)
    block = maxOverlap([...spans.values()])
  }
  const { peak, at } = block ?? sweep
  return { method: block ? 'block' : 'sweep', peak, at, block, sweep }
}

type NormalLayover = Required<Layover>

const normalizeLayover = ({ mode, value, maxBlockGapMin }: Layover = {}): NormalLayover => ({
  mode: mode ?? 'minutes',
  value: Number.isFinite(value) && value! >= 0 ? value! : 10,
  maxBlockGapMin: Number.isFinite(maxBlockGapMin) && maxBlockGapMin! >= 0 ? maxBlockGapMin! : 60,
})

// Frequency runs share their template's block_id but are separate vehicles.
const isBlockedTrip = (t: CostTrip) => t.blockId !== '' && !t.generated

// Layover in seconds per trip. Blocked trips take the gap to the next trip of their block, over every trip on the date so a
// block shared by two routes still chains. Other trips take the layover setting.
const runsOf = (trips: readonly CostTrip[], lay: NormalLayover): Run[] => {
  const out = trips.map((trip): Run => ({ trip, layoverSec: 0, next: null }))
  const blocks = new Map<string, number[]>()
  const maxGap = lay.maxBlockGapMin * 60
  trips.forEach((t, i) => {
    if (isBlockedTrip(t)) {
      const block = blocks.get(t.blockId)
      if (block) block.push(i)
      else blocks.set(t.blockId, [i])
    } else if (lay.mode === 'share') {
      // Not to the second, which over a year adds up, but near enough that one that just fits is not a hair too long.
      out[i]!.layoverSec = Number(onTop(t.end - t.start, lay.value).toFixed(6))
    } else if (lay.mode === 'percent') {
      out[i]!.layoverSec = Math.round(((t.end - t.start) * lay.value) / 100)
    } else {
      out[i]!.layoverSec = Math.round((lay.value * 60) / 2)
    }
  })
  for (const block of blocks.values()) {
    block.sort((p, q) => {
      const a = trips[p]!
      const b = trips[q]!
      return a.start - b.start || (a.tripId < b.tripId ? -1 : a.tripId > b.tripId ? 1 : 0)
    })
    for (let j = 0; j + 1 < block.length; j++) {
      const [run, next] = [out[block[j]!]!, trips[block[j + 1]!]!]
      const gap = next.start - run.trip.end
      run.next = next
      run.layoverSec = gap > 0 && gap <= maxGap ? gap : 0
    }
  }
  return out
}

interface Run {
  trip: CostTrip
  layoverSec: number
  /** What its vehicle does next, on whichever route. Null after its last trip, and without a block. */
  next: CostTrip | null
}

// Vehicles at the busiest moment on some routes, one or all. A vehicle is theirs from the start of a trip for as long as its next
// trip is on one of them too, and otherwise until its layover is over. Counting it from its first trip to its last would keep one
// that spends the day on other routes. Without a block, every trip is a vehicle of its own.
const vehiclePeak = (items: Run[]) => {
  const blocks = new Map<string, Run[]>()
  const spans: Interval[] = []
  let singles = 0
  for (const item of items) {
    const { trip: t, layoverSec } = item
    if (isBlockedTrip(t)) {
      const block = blocks.get(t.blockId)
      if (block) block.push(item)
      else blocks.set(t.blockId, [item])
    } else {
      singles++
      spans.push([t.start, t.end + layoverSec])
    }
  }
  for (const block of blocks.values()) {
    const own = new Map(block.map((run) => [run.trip, run]))
    const followers = new Set(block.map(({ next }) => next))
    for (const first of block) {
      if (followers.has(first.trip)) continue
      const span: Interval = [first.trip.start, first.trip.end]
      for (let run: Run | undefined = first; run; run = run.next ? own.get(run.next) : undefined) {
        span[1] = Math.max(span[1], run.trip.end + (run.next && own.has(run.next) ? 0 : run.layoverSec))
      }
      spans.push(span)
    }
  }
  const method = items.length === 0 ? null : blocks.size === 0 ? 'sweep' : singles === 0 ? 'block' : 'mixed'
  return { ...maxOverlap(spans), method }
}

// Empty input gives zero sums and nulls for times and methods.
const serviceRow = (items: Run[], deadheadOf: (running: number, revenue: number) => number) => {
  let running = 0
  let layover = 0
  let blocked = 0
  let first: number | null = null
  let last: number | null = null
  for (const { trip: t, layoverSec } of items) {
    running += t.end - t.start
    layover += layoverSec
    if (isBlockedTrip(t)) blocked++
    if (first === null || t.start < first) first = t.start
    if (last === null || t.end > last) last = t.end
  }
  const n = items.length
  const revenue = running + layover
  const deadhead = deadheadOf(running, revenue)
  const peak = vehiclePeak(items)
  return {
    trips: n, runningSec: running, layoverSec: layover, revenueSec: revenue, deadheadSec: deadhead, platformSec: revenue + deadhead,
    firstDep: first, lastArr: last, spanSec: first === null ? null : last! - first,
    peakVehicles: peak.peak, peakAt: peak.at, peakMethod: peak.method,
    method: n === 0 ? null : blocked === 0 ? 'setting' : blocked === n ? 'block' : 'mixed',
  }
}

export type ServiceRow = ReturnType<typeof serviceRow>

/** One date's figures per route and in total. */
export interface ServiceDay {
  date: string
  method: ServiceRow['method']
  routes: Record<string, ServiceRow>
  total: ServiceRow
  invalidTrips: number
}

/** `all` is every trip on the date: what a vehicle does next is taken across all of them, then limited to opts.routeIds. */
export const serviceDayFromTrips = (all: readonly CostTrip[], date: string, opts: DayOptions = {}, invalidTrips = 0): ServiceDay => {
  const { deadheadShare, deadheadPct } = opts
  const percent = Number.isFinite(deadheadPct) && deadheadPct! >= 0 ? deadheadPct! : DEFAULT_DEADHEAD_PCT
  const deadhead = (running: number, revenue: number) => (deadheadShare === undefined ? Math.round((running * percent) / 100) : onTop(revenue, deadheadShare))
  const f = routeFilter(opts)
  const items: Run[] = []
  const byRoute = new Map<string, Run[]>()
  for (const item of runsOf(all, normalizeLayover(opts.layover))) {
    const { routeId } = item.trip
    if (f && !f.has(routeId)) continue
    items.push(item)
    const list = byRoute.get(routeId)
    if (list) list.push(item)
    else byRoute.set(routeId, [item])
  }
  const routes = Object.fromEntries([...byRoute.keys()].sort().map((id) => [id, serviceRow(byRoute.get(id)!, deadhead)]))
  const total = serviceRow(items, deadhead)
  return { date, method: total.method, routes, total, invalidTrips }
}

/** Hours, layover, deadhead and peak for one date. Unknown dates and empty feeds give zero rows. */
export const routeServiceDay = (feed: Feed, date: string, opts: DayOptions = {}) => {
  const day = dayEntries(feed, date)
  const f = routeFilter(opts)
  const invalid = f ? day.invalid.filter((id) => f.has(feed.tripsById.get(id)!.routeId)) : day.invalid
  return serviceDayFromTrips(day.entries.map((e) => e.trip), date, opts, invalid.length)
}

const dayFigures = (row: ServiceRow, cost: number) => ({
  trips: row.trips,
  runningHrs: row.runningSec / 3600,
  layoverHrs: row.layoverSec / 3600,
  revenueHrs: row.revenueSec / 3600,
  deadheadHrs: row.deadheadSec / 3600,
  platformHrs: row.platformSec / 3600,
  spanHrs: row.spanSec === null ? null : row.spanSec / 3600,
  firstDep: row.firstDep,
  lastArr: row.lastArr,
  peakVehicles: row.peakVehicles,
  peakMethod: row.peakMethod,
  method: row.method,
  cost,
})

export type DayFigures = ReturnType<typeof dayFigures>
type PerDay = Record<DayType, DayFigures | null>

// Days weighted by how often each happens: 5 weekdays a week, or the day counts of a year.
const weightedSum = (perDay: PerDay, mult: Record<DayType, number>) => {
  const s = { trips: 0, runningHrs: 0, revenueHrs: 0, platformHrs: 0, cost: 0 }
  for (const type of DAY_TYPES) {
    const d = perDay[type]
    if (!d) continue
    const m = mult[type]
    s.trips += m * d.trips
    s.runningHrs += m * d.runningHrs
    s.revenueHrs += m * d.revenueHrs
    s.platformHrs += m * d.platformHrs
    s.cost += m * d.cost
  }
  return s
}


// Each route's cost is its rate times its hours; a total's cost is the sum of those, so per-route rates carry through.
const serviceYearOf = (dayOf: (date: string, type: DayType) => ServiceDay, opts: YearOptions) => {
  const basis = opts.rateBasis === 'platform' ? 'platform' : 'revenue'
  const rate = Number.isFinite(opts.rate) && opts.rate! >= 0 ? opts.rate! : DEFAULT_RATE
  const counts = { ...DEFAULT_DAY_COUNTS }
  const dates: Record<DayType, string | null> = { weekday: null, saturday: null, sunday: null }
  const days: Record<DayType, Pick<ServiceDay, 'date' | 'method' | 'invalidTrips'> | null> = { weekday: null, saturday: null, sunday: null }
  const results: Partial<Record<DayType, ServiceDay>> = {}
  const routeIds = new Set<string>()
  for (const type of DAY_TYPES) {
    const count = opts.dayCounts?.[type]
    if (Number.isFinite(count) && count! >= 0) counts[type] = count!
    dates[type] = opts.dates?.[type] || null
    const date = dates[type]
    if (date === null) continue
    const day = (results[type] = dayOf(date, type))
    days[type] = { date, method: day.method, invalidTrips: day.invalidTrips }
    for (const id of Object.keys(day.routes)) routeIds.add(id)
  }

  const rateFor = (routeId: string) => {
    const overrides = opts.rateOverrides
    const v = overrides && Object.hasOwn(overrides, routeId) ? overrides[routeId] : undefined
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? { rate: v, isOverride: true } : { rate, isOverride: false }
  }
  const routeCost = (row: ServiceRow, hourly: number) => hourly * (basis === 'platform' ? row.platformSec / 3600 : row.revenueSec / 3600)

  const routes = Object.fromEntries([...routeIds].sort().map((id) => {
    const own = rateFor(id)
    const perDay: PerDay = { weekday: null, saturday: null, sunday: null }
    let peak = 0
    for (const type of DAY_TYPES) {
      const day = results[type]
      const row = day && Object.hasOwn(day.routes, id) ? day.routes[id]! : null
      if (!row) continue
      perDay[type] = dayFigures(row, routeCost(row, own.rate))
      if (row.peakVehicles > peak) peak = row.peakVehicles
    }
    return [id, { rate: own.rate, rateIsOverride: own.isOverride, perDay, weekly: weightedSum(perDay, DAYS_A_WEEK), annual: weightedSum(perDay, counts), peakVehicles: peak }]
  }))

  const totals: PerDay = { weekday: null, saturday: null, sunday: null }
  let peak = 0
  for (const type of DAY_TYPES) {
    const day = results[type]
    if (!day) continue
    let cost = 0
    for (const [id, row] of Object.entries(day.routes)) cost += routeCost(row, rateFor(id).rate)
    totals[type] = dayFigures(day.total, cost)
    if (day.total.peakVehicles > peak) peak = day.total.peakVehicles
  }
  return {
    basis, rate, dayCounts: counts, dates, days, routes,
    total: { perDay: totals, weekly: weightedSum(totals, DAYS_A_WEEK), annual: weightedSum(totals, counts), peakVehicles: peak },
  }
}

/** Weekly and annual figures and cost, from one date per day type. */
export const serviceYear = (feed: Feed, opts: YearOptions = {}) => serviceYearOf((date) => routeServiceDay(feed, date, opts), opts)

/** serviceYear over plain trips: the trips running on opts.dates[type] for each day type. */
export const serviceYearFromTrips = (dayTrips: Partial<Record<DayType, readonly CostTrip[]>>, opts: YearOptions = {}) =>
  serviceYearOf((date, type) => serviceDayFromTrips(dayTrips[type] ?? [], date, opts), opts)
