// What a drawn copy of a transit route would hold, checked against its timetable.
import { bandsEqual, bandTripCount, headwayBands, meanTripMinutes } from './bands.ts'
import type { BandTimes, DayPart } from './bands.ts'
import { DAY_TYPES } from './calendar.ts'
import type { DayType } from './calendar.ts'
import { isDate } from './feed.ts'
import type { Feed, Trip } from './feed.ts'
import { tripsOnDate, tripStopTimes } from './trips.ts'

export interface CopyOptions {
  routeId: string
  /** A date that is not "YYYYMMDD" counts as absent. */
  dates?: Partial<Record<DayType, string | null>>
  dayParts?: DayPart[] | null
}

export type CopyBands = Record<DayType, BandTimes[]> & {
  /** Sunday is left empty and borrows Saturday's bands. */
  sundayMirrorsSaturday: boolean
}

export interface CopyShape {
  shapeId: string
  directionId: string
  service: CopyBands
  runTime: number | null
  runTimeDay: DayType | null
  stops: string[]
  perDay: Record<DayType, { trips: number; runningSec: number }>
}

export interface CopyCheck {
  day: DayType
  date: string
  gtfsTrips: number
  copyTrips: number
  gtfsHours: number
  copyHours: number
  diffPct: number
  tripsOk: boolean
  hoursOk: boolean
}

export interface CopyPlan {
  routeId: string
  dates: Record<DayType, string | null>
  shapes: CopyShape[]
  /** Trips left out because they have no shape. */
  unshaped: Record<DayType, number>
  reconciliation: CopyCheck[]
}

interface StopSequence {
  ids: string[]
  joined: string
  count: number
}

const round1 = (x: number) => Math.round(x * 10) / 10
const round2 = (x: number) => Math.round(x * 100) / 100

const byDay = <T>(make: (day: DayType) => T): Record<DayType, T> => ({ weekday: make('weekday'), saturday: make('saturday'), sunday: make('sunday') })

/** Per shape: bands per day type, a run time, a direction and the stop sequence. Trip counts must match; hours within 3%. */
export const serviceCopyPlan = (feed: Feed, { routeId, dates: wanted, dayParts }: CopyOptions): CopyPlan => {
  const dates = byDay((day) => {
    const want = wanted?.[day]
    return typeof want === 'string' && isDate(want) ? want : null
  })
  const plan: CopyPlan = { routeId, dates, shapes: [], unshaped: byDay(() => 0), reconciliation: [] }
  if (!feed.routes.has(routeId)) {
    for (const day of DAY_TYPES) {
      const date = dates[day]
      if (date) plan.reconciliation.push({ day, date, gtfsTrips: 0, copyTrips: 0, gtfsHours: 0, copyHours: 0, diffPct: 0, tripsOk: true, hoursOk: true })
    }
    return plan
  }

  const sequences = new Map<string, Omit<StopSequence, 'count'>>()
  const sequenceOf = (trip: Trip) => {
    const key = trip.templateId ?? trip.tripId
    let hit = sequences.get(key)
    if (!hit) {
      const ids = tripStopTimes(feed, key).map((s) => s.stopId)
      sequences.set(key, (hit = { ids, joined: ids.join('\u0001') }))
    }
    return hit
  }

  const byShape = new Map<string, { shapeId: string; days: Record<DayType, Trip[]>; dirs: Set<string>; seqs: Map<string, StopSequence>; total: number }>()
  for (const day of DAY_TYPES) {
    const date = dates[day]
    if (!date) continue
    for (const t of tripsOnDate(feed, date, { routeIds: [routeId] }).trips) {
      if (!t.shapeId) {
        plan.unshaped[day]++
        continue
      }
      let shape = byShape.get(t.shapeId)
      if (!shape) byShape.set(t.shapeId, (shape = { shapeId: t.shapeId, days: byDay(() => []), dirs: new Set(), seqs: new Map(), total: 0 }))
      shape.days[day].push(t)
      shape.dirs.add(t.directionId)
      shape.total++
      const { ids, joined } = sequenceOf(t)
      let seq = shape.seqs.get(joined)
      if (!seq) shape.seqs.set(joined, (seq = { ids, joined, count: 0 }))
      seq.count++
    }
  }

  const ordered = [...byShape.values()].sort((a, b) => b.total - a.total || (a.shapeId < b.shapeId ? -1 : a.shapeId > b.shapeId ? 1 : 0))

  for (const r of ordered) {
    const bands = byDay((day) => headwayBands(r.days[day].map((t) => t.start), dayParts).map(({ from, to, frequency }) => ({ from, to, frequency })))
    const perDay = byDay((day) => ({ trips: r.days[day].length, runningSec: r.days[day].reduce((sum, t) => sum + (t.end - t.start), 0) }))
    const mirrors = bands.sunday.length > 0 && bandsEqual(bands.saturday, bands.sunday)
    const service = { weekday: bands.weekday, saturday: bands.saturday, sunday: mirrors ? [] : bands.sunday, sundayMirrorsSaturday: mirrors }

    let runTime: number | null = null
    let runTimeDay: DayType | null = null
    for (const day of DAY_TYPES) {
      runTime = meanTripMinutes(r.days[day])
      if (runTime !== null) {
        runTimeDay = day
        break
      }
    }

    const [only] = r.dirs
    const directionId = r.dirs.size === 1 && (only === '0' || only === '1') ? only : ''
    const [best] = [...r.seqs.values()].sort((a, b) => b.count - a.count || b.ids.length - a.ids.length || (a.joined < b.joined ? -1 : 1))
    plan.shapes.push({ shapeId: r.shapeId, directionId, service, runTime, runTimeDay, stops: best ? [...best.ids] : [], perDay })
  }

  for (const day of DAY_TYPES) {
    const date = dates[day]
    if (!date) continue
    let gtfsTrips = 0
    let copyTrips = 0
    let gtfsSec = 0
    let copyMin = 0
    for (const shape of plan.shapes) {
      const { service } = shape
      const applied = day === 'sunday' && service.sundayMirrorsSaturday ? service.saturday : service[day]
      const n = applied.reduce((sum, b) => sum + bandTripCount(b.from, b.to, b.frequency), 0)
      gtfsTrips += shape.perDay[day].trips
      gtfsSec += shape.perDay[day].runningSec
      copyTrips += n
      copyMin += n * (shape.runTime ?? 0)
    }
    const diffPct = gtfsSec > 0 ? round1(((copyMin / 60 - gtfsSec / 3600) / (gtfsSec / 3600)) * 100) : 0
    plan.reconciliation.push({
      day, date, gtfsTrips, copyTrips, gtfsHours: round2(gtfsSec / 3600), copyHours: round2(copyMin / 60), diffPct,
      tripsOk: gtfsTrips === copyTrips, hoursOk: Math.abs(diffPct) <= 3,
    })
  }
  return plan
}
