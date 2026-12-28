// The loaded feed. stop_times.txt is the one big table, so it is stored as parallel typed arrays sorted by (trip, sequence)
// with an offset table; every other file stays as small row objects. Bad data is counted and skipped, never thrown on.
import { CsvStream, field, parseTime, tableReader } from './csv.ts'
import type { Row, Table } from './csv.ts'

export interface StopTimes {
  tripIds: string[]
  stopIds: string[]
  /** Per row: index into tripIds and stopIds. */
  trip: Int32Array
  stop: Int32Array
  seq: Int32Array
  arr: Int32Array
  dep: Int32Array
  /** 1 or 0 as the feed says, 255 when it does not. */
  tp: Uint8Array
  /** What riders cannot do there: NO_BOARDING, NO_ALIGHTING, both or neither. */
  not: Uint8Array
  /** Whether they cannot do something anywhere. */
  isRestricted: boolean
  /** Rows of trip i run from tripStart[i] up to tripStart[i + 1]. */
  tripStart: Int32Array
  rowCount: number
  badRows: number
  /** Rows with a time that cannot be read. */
  badTimes: number
  duplicateRows: number
}

/** A `pickup_type` or `drop_off_type` of 1. Where riders have to phone or ask the driver, they still can. */
export const NO_BOARDING = 1
export const NO_ALIGHTING = 2
/** Only the vehicle stops there, as for a layover or a change of drivers. */
export const NOT_FOR_RIDERS = NO_BOARDING | NO_ALIGHTING

export interface Stop {
  id: string
  lat: number | null
  lon: number | null
  parent: string
  locationType: string
  wheelchair: string
  children: string[]
}

export interface Frequency {
  start: number
  end: number
  headway: number
  exact: 0 | 1
}

/** A row of trips.txt. */
export interface FeedTrip {
  id: string
  routeId: string
  serviceId: string
  directionId: string
  blockId: string
  shapeId: string
  wheelchair: string
  /** Index into StopTimes.tripIds, -1 when the trip has no stop times. */
  ti: number
  freq: Frequency[] | null
  routeOk: boolean
}

/** A trip running on a date; a frequency template gives one per departure. */
export interface Trip {
  tripId: string
  routeId: string
  directionId: string
  blockId: string
  serviceId: string
  shapeId: string
  start: number
  end: number
  generated: boolean
  templateId: string | null
  exactTimes: 0 | 1 | null
}

export interface CalendarEntry {
  id: string
  start: string
  end: string
  /** Sunday first. */
  days: boolean[]
}

export interface DateRange {
  start: string
  end: string
}

export interface DayTrips {
  date: string
  entries: { ti: number; off: number; trip: Trip }[]
  invalid: string[]
}

export interface FeedProblems {
  tripsUnknownRoute: number
  tripsUnknownService: number
  stopTimesUnknownTrip: number
  stopTimesUnknownStop: number
  calendarEndBeforeStart: number
}

export interface Feed {
  tables: Record<string, Table>
  st: StopTimes
  /** Longitudes and latitudes in turn, by shape_id. */
  shapes: Map<string, Float64Array>
  problems: FeedProblems
  trips: FeedTrip[]
  tripsById: Map<string, FeedTrip>
  routes: Map<string, Row>
  stops: Map<string, Stop>
  calendar: CalendarEntry[]
  calendarDates: Map<string, { add: string[]; rem: string[] }>
  tripIndex: Map<string, number>
  stopIndex: Map<string, number>
  // Filled by the queries on first use.
  range?: DateRange | null
  activeCache: Map<string, string[]>
  dayCache: Map<string, DayTrips>
  headsigns?: Map<string, string>
}

export const isDate = (s: string) => /^\d{8}$/.test(s)

/** Collects stop_times.txt rows into the compact store. */
export class StopTimesBuilder {
  private cap = 65536
  private n = 0
  private trip = new Int32Array(this.cap)
  private stop = new Int32Array(this.cap)
  private seq = new Int32Array(this.cap)
  private arr = new Int32Array(this.cap)
  private dep = new Int32Array(this.cap)
  private tp = new Uint8Array(this.cap)
  private not = new Uint8Array(this.cap)
  private tripIds: string[] = []
  private stopIds: string[] = []
  private tripLookup = new Map<string, number>()
  private stopLookup = new Map<string, number>()
  private badRows = 0
  private badTimes = 0
  private col: { trip: number; arr: number; dep: number; stop: number; seq: number; tp: number; on: number; off: number } | null = null

  header(fields: string[]) {
    const at = (name: string) => fields.indexOf(name)
    this.col = { trip: at('trip_id'), arr: at('arrival_time'), dep: at('departure_time'), stop: at('stop_id'), seq: at('stop_sequence'), tp: at('timepoint'), on: at('pickup_type'), off: at('drop_off_type') }
  }

  private grow() {
    this.cap *= 2
    const widen = <T extends Int32Array | Uint8Array>(old: T, wider: T) => {
      wider.set(old.subarray(0, this.n))
      return wider
    }
    this.trip = widen(this.trip, new Int32Array(this.cap))
    this.stop = widen(this.stop, new Int32Array(this.cap))
    this.seq = widen(this.seq, new Int32Array(this.cap))
    this.arr = widen(this.arr, new Int32Array(this.cap))
    this.dep = widen(this.dep, new Int32Array(this.cap))
    this.tp = widen(this.tp, new Uint8Array(this.cap))
    this.not = widen(this.not, new Uint8Array(this.cap))
  }

  row(v: string[]) {
    const c = this.col
    if (!c) return
    const tripId = c.trip >= 0 ? v[c.trip]!.trim() : ''
    const stopId = c.stop >= 0 ? v[c.stop]!.trim() : ''
    const seqText = c.seq >= 0 ? v[c.seq]!.trim() : ''
    if (tripId === '' || stopId === '' || !/^-?\d+$/.test(seqText)) {
      this.badRows++
      return
    }
    let ti = this.tripLookup.get(tripId)
    if (ti === undefined) {
      ti = this.tripIds.push(tripId) - 1
      this.tripLookup.set(tripId, ti)
    }
    let si = this.stopLookup.get(stopId)
    if (si === undefined) {
      si = this.stopIds.push(stopId) - 1
      this.stopLookup.set(stopId, si)
    }
    let a = c.arr >= 0 ? parseTime(v[c.arr]!) : -1
    let d = c.dep >= 0 ? parseTime(v[c.dep]!) : -1
    if ((a < 0 && c.arr >= 0 && v[c.arr]!.trim()) || (d < 0 && c.dep >= 0 && v[c.dep]!.trim())) this.badTimes++
    if (a < 0) a = d
    else if (d < 0) d = a
    let tp = 255
    if (c.tp >= 0) {
      const t = v[c.tp]!.trim()
      if (t === '1') tp = 1
      else if (t === '0') tp = 0
    }
    if (this.n === this.cap) this.grow()
    const k = this.n++
    this.trip[k] = ti
    this.stop[k] = si
    this.seq[k] = Number(seqText)
    this.arr[k] = a
    this.dep[k] = d
    this.tp[k] = tp
    this.not[k] = (c.on >= 0 && v[c.on]!.trim() === '1' ? NO_BOARDING : 0) | (c.off >= 0 && v[c.off]!.trim() === '1' ? NO_ALIGHTING : 0)
  }

  finish(): StopTimes {
    const { n, trip, seq } = this
    const nTrips = this.tripIds.length

    // Counting sort by trip (rows of one trip stay in read order), then a stable insertion sort by sequence inside each
    // trip. Feeds are nearly sorted, so this is close to linear.
    const start = new Int32Array(nTrips + 1)
    for (let i = 0; i < n; i++) start[trip[i]! + 1]!++
    for (let i = 0; i < nTrips; i++) start[i + 1]! += start[i]!
    const fill = start.slice(0, nTrips)
    const perm = new Int32Array(n)
    for (let i = 0; i < n; i++) perm[fill[trip[i]!]!++] = i
    for (let t = 0; t < nTrips; t++) {
      for (let i = start[t]! + 1; i < start[t + 1]!; i++) {
        const p = perm[i]!
        const key = seq[p]!
        let k = i - 1
        while (k >= start[t]! && seq[perm[k]!]! > key) {
          perm[k + 1] = perm[k]!
          k--
        }
        perm[k + 1] = p
      }
    }

    // A duplicate (trip, sequence) keeps the first row read; the stable sort puts it first.
    const keep = new Uint8Array(n)
    let kept = 0
    let duplicateRows = 0
    for (let t = 0; t < nTrips; t++) {
      for (let i = start[t]!; i < start[t + 1]!; i++) {
        if (i > start[t]! && seq[perm[i]!] === seq[perm[i - 1]!]) {
          duplicateRows++
          continue
        }
        keep[i] = 1
        kept++
      }
    }
    const out: StopTimes = {
      tripIds: this.tripIds, stopIds: this.stopIds,
      trip: new Int32Array(kept), stop: new Int32Array(kept), seq: new Int32Array(kept),
      arr: new Int32Array(kept), dep: new Int32Array(kept), tp: new Uint8Array(kept), not: new Uint8Array(kept), isRestricted: false,
      tripStart: new Int32Array(nTrips + 1),
      rowCount: kept, badRows: this.badRows, badTimes: this.badTimes, duplicateRows,
    }
    let w = 0
    for (let t = 0; t < nTrips; t++) {
      out.tripStart[t] = w
      for (let i = start[t]!; i < start[t + 1]!; i++) {
        if (!keep[i]) continue
        const r = perm[i]!
        out.trip[w] = trip[r]!
        out.stop[w] = this.stop[r]!
        out.seq[w] = seq[r]!
        out.arr[w] = this.arr[r]!
        out.dep[w] = this.dep[r]!
        out.tp[w] = this.tp[r]!
        if ((out.not[w] = this.not[r]!)) out.isRestricted = true
        w++
      }
    }
    out.tripStart[nTrips] = w
    return out
  }
}

/** Collects shapes.txt, which can hold a million points. */
class ShapesBuilder {
  private rows = new Map<string, number[]>()
  private col = [-1, -1, -1, -1] as [number, number, number, number]

  header(fields: string[]) {
    this.col = ['shape_id', 'shape_pt_sequence', 'shape_pt_lon', 'shape_pt_lat'].map((name) => fields.indexOf(name)) as typeof this.col
  }

  row(v: string[]) {
    if (this.col.includes(-1)) return
    const [id, seq, lon, lat] = this.col.map((at) => v[at]!.trim()) as [string, string, string, string]
    const place = [Number(seq || NaN), Number(lon || NaN), Number(lat || NaN)]
    if (id === '' || !place.every(Number.isFinite)) return
    const own = this.rows.get(id)
    if (own) own.push(...place)
    else this.rows.set(id, place)
  }

  finish(): Map<string, Float64Array> {
    return new Map([...this.rows].map(([id, flat]) => {
      const order = Array.from({ length: flat.length / 3 }, (_, i) => i).sort((a, b) => flat[3 * a]! - flat[3 * b]!)
      const out = new Float64Array(order.length * 2)
      order.forEach((from, i) => out.set([flat[3 * from + 1]!, flat[3 * from + 2]!], 2 * i))
      return [id, out]
    }))
  }
}

const toNum = (s: string) => {
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : null
}

export const buildFeed = (tables: Record<string, Table>, st: StopTimes = new StopTimesBuilder().finish(), shapes: Feed['shapes'] = new Map()): Feed => {
  const rowsOf = (name: string) => tables[name]?.rows ?? []
  const problems: FeedProblems = { tripsUnknownRoute: 0, tripsUnknownService: 0, stopTimesUnknownTrip: 0, stopTimesUnknownStop: 0, calendarEndBeforeStart: 0 }

  const routes = new Map<string, Row>()
  for (const row of rowsOf('routes.txt')) {
    const id = field(row, 'route_id')
    if (id !== '' && !routes.has(id)) routes.set(id, row)
  }

  const stops = new Map<string, Stop>()
  for (const row of rowsOf('stops.txt')) {
    const id = field(row, 'stop_id')
    if (id === '' || stops.has(id)) continue
    stops.set(id, {
      id, lat: toNum(field(row, 'stop_lat')), lon: toNum(field(row, 'stop_lon')),
      parent: field(row, 'parent_station'), locationType: field(row, 'location_type'),
      wheelchair: field(row, 'wheelchair_boarding'), children: [],
    })
  }
  for (const stop of stops.values()) {
    if (stop.parent !== '') stops.get(stop.parent)?.children.push(stop.id)
  }

  const services = new Set<string>()
  const calendarById = new Map<string, CalendarEntry>()
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  for (const row of rowsOf('calendar.txt')) {
    const id = field(row, 'service_id')
    if (id === '') continue
    services.add(id)
    const start = field(row, 'start_date')
    const end = field(row, 'end_date')
    if (!isDate(start) || !isDate(end)) continue
    if (end < start) {
      problems.calendarEndBeforeStart++
      continue
    }
    calendarById.set(id, { id, start, end, days: weekdays.map((day) => field(row, day) === '1') })
  }

  const calendarDates: Feed['calendarDates'] = new Map()
  for (const row of rowsOf('calendar_dates.txt')) {
    const id = field(row, 'service_id')
    const date = field(row, 'date')
    const type = field(row, 'exception_type')
    if (id === '' || !isDate(date) || (type !== '1' && type !== '2')) continue
    services.add(id)
    let slot = calendarDates.get(date)
    if (!slot) calendarDates.set(date, (slot = { add: [], rem: [] }))
    ;(type === '1' ? slot.add : slot.rem).push(id)
  }

  const frequencies = new Map<string, Frequency[]>()
  for (const row of rowsOf('frequencies.txt')) {
    const id = field(row, 'trip_id')
    const start = parseTime(field(row, 'start_time'))
    const end = parseTime(field(row, 'end_time'))
    const headway = parseInt(field(row, 'headway_secs'), 10)
    if (id === '' || start < 0 || end < 0 || !(headway > 0)) continue
    let list = frequencies.get(id)
    if (!list) frequencies.set(id, (list = []))
    list.push({ start, end, headway, exact: field(row, 'exact_times') === '1' ? 1 : 0 })
  }

  const tripIndex = new Map(st.tripIds.map((id, i) => [id, i]))
  const stopIndex = new Map(st.stopIds.map((id, i) => [id, i]))

  const trips: FeedTrip[] = []
  const tripsById = new Map<string, FeedTrip>()
  for (const row of rowsOf('trips.txt')) {
    const id = field(row, 'trip_id')
    if (id === '' || tripsById.has(id)) continue
    const routeId = field(row, 'route_id')
    const trip: FeedTrip = {
      id, routeId, serviceId: field(row, 'service_id'),
      directionId: field(row, 'direction_id'), blockId: field(row, 'block_id'),
      shapeId: field(row, 'shape_id'), wheelchair: field(row, 'wheelchair_accessible'),
      ti: tripIndex.get(id) ?? -1, freq: frequencies.get(id) ?? null, routeOk: routes.has(routeId),
    }
    if (!trip.routeOk) problems.tripsUnknownRoute++
    if (!services.has(trip.serviceId)) problems.tripsUnknownService++
    tripsById.set(id, trip)
    trips.push(trip)
  }

  for (let i = 0; i < st.tripIds.length; i++) {
    if (!tripsById.has(st.tripIds[i]!)) problems.stopTimesUnknownTrip += st.tripStart[i + 1]! - st.tripStart[i]!
  }
  for (let i = 0; i < st.rowCount; i++) {
    if (!stops.has(st.stopIds[st.stop[i]!]!)) problems.stopTimesUnknownStop++
  }

  return {
    tables, st, shapes, problems, trips, tripsById, routes, stops, calendar: [...calendarById.values()], calendarDates, tripIndex, stopIndex,
    activeCache: new Map(), dayCache: new Map(),
  }
}

// A few thousand rows of a typical feed.
const SLICE = 256 * 1024

const feedReader = () => {
  const tables: Record<string, Table> = {}
  const builder = new StopTimesBuilder()
  const shapes = new ShapesBuilder()
  const open = (name: string) => {
    if (name === 'stop_times.txt') return new CsvStream((h) => builder.header(h), (v) => builder.row(v))
    if (name === 'shapes.txt') return new CsvStream((h) => shapes.header(h), (v) => shapes.row(v))
    const { table, stream } = tableReader()
    tables[name] = table
    return stream
  }
  return { open, finish: () => buildFeed(tables, builder.finish(), shapes.finish()) }
}

/** A feed from its files' text, keyed by file name. */
export const feedFromTexts = (texts: Record<string, string>): Feed => {
  const reader = feedReader()
  for (const [name, text] of Object.entries(texts)) {
    const stream = reader.open(name)
    stream.write(text)
    stream.end()
  }
  return reader.finish()
}

export interface ReadOptions {
  /** Awaited between slices of text so the caller can stay responsive. */
  pause?: () => Promise<void> | void
  /** Share of the text read so far, 0 to 1. */
  onProgress?: (share: number) => void
}

/** feedFromTexts for large feeds: the same result, read in slices. */
export const readFeed = async (texts: Record<string, string>, { pause, onProgress }: ReadOptions = {}): Promise<Feed> => {
  const reader = feedReader()
  const total = Object.values(texts).reduce((sum, text) => sum + text.length, 0)
  let done = 0
  for (const [name, text] of Object.entries(texts)) {
    const stream = reader.open(name)
    for (let at = 0; at < text.length; at += SLICE) {
      const slice = text.substring(at, at + SLICE)
      stream.write(slice)
      done += slice.length
      onProgress?.(done / total)
      await pause?.()
    }
    stream.end()
  }
  return reader.finish()
}
