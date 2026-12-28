// The streets that transit routes run along, each drawn once, with all the trips that go the same way there taken together.
import { classOf, EDGES, everyIn, type Hours } from './frequency.ts'
import { bearing, bearingGap, distFt, FT_PER_MI, lengthMi, MI_PER_DEG, type LngLat } from './paths.ts'
import { pointInRing } from './boxHits.ts'
import { stretch } from './stopPlacing.ts'
import { DAY_TYPES, type DayType } from './schedule.ts'

export type AllDay = 'first' | 'last' | 'span' | 'active' | 'days' | 'trips'

/** The trips one way along one path. */
export interface StreetRun {
  route: string
  /** Its direction. */
  way: string
  /** Only those of one kind share a street: a train under it does not. */
  kind: string
  path: readonly LngLat[]
  /** When its trips leave, in minutes. */
  starts: readonly number[]
  /** The representative days with trips, for a days-of-service map. */
  days?: DayType[]
  /** What each takes. */
  minutes: number
  /** When the last of them to end does, where they do not all take as long. */
  end?: number
  /** Of the existing network, when two are compared. */
  isBefore?: boolean
}
export interface Street {
  /** In the order of the runs. */
  routes: string[]
  /** Null where only the existing network runs. */
  every: number | null
  /** In the existing network, when two are compared. Null where it does not run. */
  before?: number | null
  level?: number | null
  oldLevel?: number | null
  miles: number
  paths: LngLat[][]
}

/** Paths are compared in pieces this long. */
const PIECE_FT = 264
/** Farther to the side than this is another street. */
const BESIDE_FT = 90
/** Two pieces that point further apart than this are not along each other. */
const TURNED = 30
/** Shorter than this many pieces, a change is where two paths were drawn a little apart. */
const SHORT = 3

interface Piece {
  run: number
  at: LngLat
  heading: number
  /** From 0 to 1 along its path. */
  share: number
  isCovered: boolean
  /** The one whose line stands for it on the map, and for that one, the street that the line is part of. */
  by?: Piece
  street?: string
}
interface Drawn extends Omit<Street, 'paths' | 'miles'> { run: number; from: number; to: number; key: string }

/** One way along a street. Each run contributes once, even on a loop. A passing time is estimated along the path from its average trip duration. */
function levelOneWay(metric: AllDay, pieces: ReadonlyMap<number, Piece>, runs: readonly StreetRun[], existing: boolean): number | null {
  let first = Infinity, last = -Infinity, trips = 0, days = 0
  const hours = new Set<number>()
  for (const { run, share } of pieces.values()) {
    const one = runs[run]!
    if (!!one.isBefore !== existing) continue
    trips += one.starts.length
    if (metric === 'days') {
      for (const day of one.days ?? []) days |= 1 << DAY_TYPES.indexOf(day)
    } else if (metric !== 'trips') {
      for (const start of one.starts) {
        const minute = Math.round(start + one.minutes * share)
        if (metric === 'active') hours.add(Math.floor(minute / 60))
        first = Math.min(first, minute)
        last = Math.max(last, minute)
      }
    }
  }
  if (!trips) return null
  switch (metric) {
    case 'first': return first
    case 'last': return last
    case 'span': return last - first
    case 'active': return hours.size
    case 'trips': return trips
    case 'days': return days || null
  }
}

/** A street with trips both ways is as good as its worse direction: people need the way back as well. Trips and days are those of both. */
function levelAt(metric: AllDay, ways: readonly [ReadonlyMap<number, Piece>, ReadonlyMap<number, Piece>], runs: readonly StreetRun[], existing: boolean): number | null {
  if (metric === 'trips' || metric === 'days') return levelOneWay(metric, new Map([...ways[1], ...ways[0]]), runs, existing)
  const found = ways.flatMap((way) => levelOneWay(metric, way, runs, existing) ?? [])
  return found.length ? (metric === 'first' ? Math.max(...found) : Math.min(...found)) : null
}

type Side = ReadonlyMap<number, Piece>
export interface StreetOptions {
  metric?: AllDay
  compare?: boolean
  /** Leaves out what is outside. */
  within?: LngLat[][][] | null
  /** Leaves out what does not run along one of these lines. */
  along?: readonly (readonly LngLat[])[] | null
  /** For each short piece of street, what runs each way there. */
  onStreet?: (sides: readonly [Side, Side], runs: readonly StreetRun[], miles: number) => void
}
/** What the trips of one transit route run along a street, from its first trip to its last whatever the hours asked about are. */
export interface Ridden { route: string; isBefore: boolean; minutes: number; miles: number }
export interface StreetService {
  streets: Street[]
  /** What runs along each of them. */
  ridden: Ridden[][]
  /** What runs along streets without trips in the hours asked about. */
  idle: Ridden[]
  /** What each transit route runs in all, with what is outside. */
  all: Ridden[]
}
export const sharedStreets = async (all: readonly StreetRun[], hours: readonly Hours[], pause?: () => Promise<void> | void, options?: StreetOptions): Promise<Street[]> => (await streetService(all, hours, pause, options)).streets

/** Adds up what trips run, by transit route and network. */
function adder() {
  const found = new Map<string, Ridden>()
  return { found, add: ({ route, isBefore = false }: StreetRun, minutes: number, miles: number) => {
    const key = `${isBefore ? 1 : 0} ${route}`
    const own = found.get(key) ?? { route, isBefore, minutes: 0, miles: 0 }
    own.minutes += minutes
    own.miles += miles
    found.set(key, own)
  } }
}

/** In the best of the hours given. The trips of the existing network are never taken together with those of the proposed one. */
export async function streetService(all: readonly StreetRun[], hours: readonly Hours[], pause: () => Promise<void> | void = () => {}, { metric, compare, within, along: lines, onStreet }: StreetOptions = {}): Promise<StreetService> {
  const inHours = ({ starts, minutes }: StreetRun) => metric ? starts.length : starts.filter((start) => hours.some(({ from, to }) => start + minutes >= from && start < to)).length
  // Those without trips in these hours come last. They change nothing on the map, but what they run is counted.
  const runs = all.filter((run) => run.path.length > 1 && run.starts.length).map((run) => ({ ...run, feet: lengthMi(run.path) * FT_PER_MI, trips: inHours(run) })).sort((a, b) => b.trips - a.trips || b.feet - a.feet)
  const order = new Map([...new Set(all.map(({ route }) => route))].map((route, i) => [route, i]))
  const pieces = runs.map(({ path, feet }, run) => piecesOf(path, feet, run))
  await pause()
  const isCompared = compare ?? all.some(({ isBefore }) => isBefore)
  const onLine = lines && finder(lines.flatMap((path, i) => (path.length > 1 ? piecesOf(path, lengthMi(path) * FT_PER_MI, i) : [])))
  const isIn = (piece: Piece) => (!within || within.some(([outer, ...holes]) => pointInRing(piece.at, outer!) && !holes.some((hole) => pointInRing(piece.at, hole)))) && (!onLine || onLine(piece).some((one) => isAlong(one, piece)))
  const inside = within || onLine ? pieces.map((own) => own.map(isIn)) : null
  const near = finder(inside ? pieces.flatMap((own, run) => own.filter((_, i) => inside[run]![i])) : pieces.flat())
  const known = new Map<string, number | null>()
  const drawn: Drawn[] = []
  for (const [run, own] of pieces.entries()) {
    if (!runs[run]!.trips) break
    if (run % 20 === 0) await pause()
    const found: Drawn[] = []
    for (const [i, piece] of own.entries()) {
      if (piece.isCovered || (inside && !inside[run]![i])) continue
      const { kind } = runs[run]!
      piece.by = piece
      const [same, other] = [new Map<number, Piece>([[run, piece]]), new Map<number, Piece>()]
      for (const one of near(piece)) {
        if (runs[one.run]!.kind !== kind || one === piece) continue
        const gap = bearingGap(one.heading, piece.heading)
        const side = gap <= TURNED ? same : gap >= 180 - TURNED ? other : null
        if (!side) continue
        one.by ??= piece
        if (!runs[one.run]!.trips) continue
        if (!side.has(one.run)) side.set(one.run, one)
        one.isCovered = true
      }
      onStreet?.([same, other], runs, runs[run]!.feet / own.length / FT_PER_MI)
      const everyOf = (isBefore: boolean): number | null => {
        const found = [same, other].flatMap((side) => together(runs, isCompared ? new Map([...side].filter(([one]) => !!runs[one]!.isBefore === isBefore)) : side, hours, known) ?? [])
        return found.length ? Math.min(...found) : null
      }
      const value = (existing: boolean) => metric ? levelAt(metric, [same, other], runs, existing) : everyOf(existing)
      const [now, was] = [value(false), isCompared ? value(true) : null]
      if (now === null && was === null) continue
      const routes = [...new Set([...same.keys(), ...other.keys()].map((one) => runs[one]!.route))].sort((a, b) => order.get(a)! - order.get(b)!)
      found.push({
        run, from: i, to: i + 1, key: [now, was, ...routes].join(), routes,
        every: metric ? null : now, ...(isCompared && { before: metric ? null : was }),
        ...(metric && { level: now, ...(isCompared && { oldLevel: was }) }),
      })
    }
    // Where it leaves a street that is drawn already, its line starts on that street.
    const some = joined(found)
    for (const { from, to, key } of some) for (let i = from; i < to; i++) own[i]!.street = key
    const reaches = (i: number) => i >= 0 && i < own.length && (!inside || inside[run]![i]!)
    drawn.push(...some.map((one, i) => ({
      ...one, from: reaches(one.from - 1) && some[i - 1]?.to !== one.from ? one.from - 0.5 : one.from, to: reaches(one.to) && some[i + 1]?.from !== one.to ? one.to + 0.5 : one.to,
    })))
  }
  const streets = new Map<string, Street>()
  for (const { run, from, to, key, ...values } of drawn) {
    const { path, feet } = runs[run]!
    const count = pieces[run]!.length
    const own = stretch(path, (from / count) * feet, (to / count) * feet)
    const street = streets.get(key)
    if (street) { street.paths.push(own); street.miles += lengthMi(own) }
    else streets.set(key, { ...values, miles: lengthMi(own), paths: [own] })
  }
  await pause()
  const sorted = [...streets].sort(([, a], [, b]) => (a.every ?? Infinity) - (b.every ?? Infinity) || b.miles - a.miles)
  const [along, idle, whole] = [new Map(sorted.map(([key]) => [key, adder()])), adder(), adder()]
  for (const [run, own] of pieces.entries()) {
    const { starts, minutes, feet } = runs[run]!
    const [time, miles] = [(minutes * starts.length) / own.length, ((feet / FT_PER_MI) * starts.length) / own.length]
    whole.add(runs[run]!, time * own.length, miles * own.length)
    for (const [i, { by }] of own.entries()) if (!inside || inside[run]![i]) (along.get(by?.street ?? '') ?? idle).add(runs[run]!, time, miles)
  }
  const listOf = ({ found }: ReturnType<typeof adder>) => [...found.values()]
  return { streets: sorted.map(([, street]) => street), ridden: [...along.values()].map(listOf), idle: listOf(idle), all: listOf(whole) }
}

/** Miles of street in each class of frequency, the most frequent first, in each hour from midnight. Trips are taken together as on the map. */
export async function milesByHour(all: readonly StreetRun[], pause: () => Promise<void> | void = () => {}, only: Pick<StreetOptions, 'within' | 'along'> = {}): Promise<number[][]> {
  const runs = all.filter(({ starts }) => starts.length)
  const count = Math.ceil(runs.reduce((last, { starts, minutes }) => Math.max(last, starts.reduce((most, start) => Math.max(most, start), 0) + minutes), 0) / 60)
  const byHour = Array.from({ length: count }, () => [...EDGES, 0].map(() => 0))
  const known = new Map<string, (number | null)[]>()
  await streetService(runs, [{ from: 0, to: count * 60 }], pause, { ...only, onStreet: (sides, sorted, miles) => {
    const key = sides.map((side) => [...side.keys()].sort((a, b) => a - b).join()).join('|')
    let found = known.get(key)
    if (!found) known.set(key, (found = byHour.map((_, hour) => {
      const every = sides.flatMap((side) => together(sorted, side, [{ from: hour * 60, to: (hour + 1) * 60 }], new Map()) ?? [])
      return every.length ? classOf(Math.min(...every)) : null
    })))
    for (const [hour, at] of found.entries()) if (at !== null) byHour[hour]![at]! += miles
  } })
  return byHour
}
function piecesOf(path: readonly LngLat[], feet: number, run: number): Piece[] {
  const count = Math.max(1, Math.round(feet / PIECE_FT))
  const ends = evenly(path, count, feet)
  return ends.slice(1).map((to, i): Piece => ({ run, at: middle(ends[i]!, to), heading: bearing(ends[i]!, to) ?? 0, share: (i + 0.5) / count, isCovered: false }))
}
/** Miles of street that any of some paths run along. One that several run along, or one there and back, counts once. */
export function streetMiles(paths: readonly (readonly LngLat[])[]): number {
  const long = paths.filter((path) => path.length > 1).map((path) => ({ path, miles: lengthMi(path) })).filter(({ miles }) => miles > 0).sort((a, b) => b.miles - a.miles)
  const pieces = long.map(({ path, miles }, run) => piecesOf(path, miles * FT_PER_MI, run))
  const near = finder(pieces.flat())
  let sum = 0
  for (const [run, own] of pieces.entries()) for (const piece of own) {
    if (piece.isCovered) continue
    sum += long[run]!.miles / own.length
    for (const one of near(piece)) if (isAlong(one, piece)) one.isCovered = true
  }
  return sum
}
/** Whether two pieces go the same way or the opposite one. */
const isAlong = (a: Piece, b: Piece): boolean => { const gap = bearingGap(a.heading, b.heading); return gap <= TURNED || gap >= 180 - TURNED }

/** What runs one way along a line. At least half of its length has each figure or a better one. */
export interface AlongWay {
  /** Minutes between trips of all that share a street. Null where most of the line has none. */
  every: number | null
  /** The best and the worst along it. The worst is null where part of it has none. */
  best: number | null
  worst: number | null
  /** When the first trip and the last one come by, in minutes. */
  first: number | null
  last: number | null
  trips: number
  /** The share of the line with a trip at least as often as the target. */
  meets?: number
}
export interface AlongLine { miles: number; /** The way that the line was drawn, and back. */ ways: [AlongWay | null, AlongWay | null]; /** Miles of the line that each transit route runs along, the longest first. */ routes: { id: string; miles: number }[] }
/** What runs along a line, all transit routes there taken together. Those that only cross it or turn on it do not count. */
export function serviceAlong(line: readonly LngLat[], all: readonly StreetRun[], hours: readonly Hours[], target?: number): AlongLine {
  const miles = lengthMi(line)
  const runs = all.filter(({ path, starts }) => path.length > 1 && starts.length).map((run) => ({ ...run, isBefore: false }))
  const near = finder(runs.flatMap(({ path }, run) => piecesOf(path, lengthMi(path) * FT_PER_MI, run)))
  const own = miles > 0 ? piecesOf(line, miles * FT_PER_MI, -1) : []
  const sides = own.map((piece) => {
    const both: [Map<number, Piece>, Map<number, Piece>] = [new Map(), new Map()]
    for (const one of near(piece)) {
      if (!isAlong(one, piece)) continue
      const side = both[bearingGap(one.heading, piece.heading) <= TURNED ? 0 : 1]
      if (!side.has(one.run)) side.set(one.run, one)
    }
    return both
  })
  const count = new Map<string, number>()
  for (const both of sides) for (const route of new Set(both.flatMap((side) => [...side.keys()].map((run) => runs[run]!.route)))) count.set(route, (count.get(route) ?? 0) + 1)
  const routes = [...count].filter(([, some]) => some >= Math.min(SHORT, own.length)).sort(([, a], [, b]) => b - a).map(([id, some]) => ({ id, miles: (some / own.length) * miles }))
  const stays = new Set(routes.map(({ id }) => id))
  const known = new Map<string, number | null>()
  const kinds = [...new Set(runs.map(({ kind }) => kind))]
  const wayOf = (at: 0 | 1): AlongWay | null => {
    const each = sides.map((both) => new Map([...both[at]].filter(([run]) => stays.has(runs[run]!.route))))
    if (!each.some(({ size }) => size)) return null
    // A train does not share the stops of a bus.
    const every = each.map((side) => kinds.reduce((least, kind) => Math.min(least, together(runs, new Map([...side].filter(([run]) => runs[run]!.kind === kind)), hours, known) ?? Infinity), Infinity))
    const half = (values: readonly number[], isMore = false) => [...values].sort((a, b) => (isMore ? b - a : a - b))[Math.floor((values.length - 1) / 2)]!
    const finite = (value: number) => (Number.isFinite(value) ? value : null)
    const levels = (metric: AllDay, none: number) => each.map((side) => levelOneWay(metric, side, runs, false) ?? none)
    return {
      every: finite(half(every)), best: finite(Math.min(...every)), worst: finite(Math.max(...every)),
      first: finite(half(levels('first', Infinity))), last: finite(half(levels('last', -Infinity), true)), trips: half(levels('trips', 0), true),
      ...(target && { meets: every.filter((one) => one <= target).length / every.length }),
    }
  }
  return { miles, ways: [wayOf(0), wayOf(1)], routes }
}

export interface Named { name: string; path: readonly LngLat[] }
/** Farther than this from the middle of a street, a transit route is on another one. */
const NAMED_FT = 60
/** Finds the names of the streets that some lines run along. Streets are given a part at a time, so that a large region is never held as a whole. */
export function naming(lines: readonly (readonly LngLat[][])[]) {
  const pieces = lines.map((paths, i) => paths.flatMap((path) => (path.length > 1 ? piecesOf(path, lengthMi(path) * FT_PER_MI, i) : [])))
  const near = finder(pieces.flat())
  const closest = new Map<Piece, { ft: number; name: string }>()
  return {
    add(streets: readonly Named[]): void {
      for (const [i, { name, path }] of streets.entries()) for (const one of path.length > 1 ? piecesOf(path, lengthMi(path) * FT_PER_MI, i) : []) for (const piece of near(one)) {
        if (!isAlong(one, piece)) continue
        const turn = ((bearing(one.at, piece.at) ?? one.heading) - one.heading) * Math.PI / 180
        const ft = Math.abs(Math.sin(turn)) * distFt(one.at, piece.at)
        if (ft <= NAMED_FT && ft < (closest.get(piece)?.ft ?? Infinity)) closest.set(piece, { ft, name })
      }
    },
    /** For each line, the longest first. Short stretches are left out where another is longer. */
    names: (): string[][] => pieces.map((own) => {
      const count = new Map<string, number>()
      for (const piece of own) { const name = closest.get(piece)?.name; if (name) count.set(name, (count.get(name) ?? 0) + 1) }
      // A train on its own way has no name for sharing one with a street now and then.
      if ([...count.values()].reduce((sum, some) => sum + some, 0) < own.length / 2) return []
      return [...count].sort(([, one], [, other]) => other - one).filter(([, some], i) => !i || some >= SHORT).map(([name]) => name)
    }),
  }
}
const middle = (a: LngLat, b: LngLat): LngLat => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
/** The ends of pieces of the same length. */
function evenly(path: readonly LngLat[], count: number, feet: number): LngLat[] {
  const ends: LngLat[] = [path[0]!]
  let walked = 0
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!]
    const length = distFt(a, b)
    for (let next = (ends.length / count) * feet; ends.length < count && next <= walked + length; next = (ends.length / count) * feet) {
      const share = length > 0 ? (next - walked) / length : 0
      ends.push([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share])
    }
    walked += length
  }
  return [...ends, path.at(-1)!]
}

/** The same trips are along each other for miles, so they are compared where they first meet. */
function together(runs: readonly StreetRun[], side: ReadonlyMap<number, Piece>, hours: readonly Hours[], known: Map<string, number | null>): number | null {
  if (!side.size) return null
  const key = [...side.keys()].sort((a, b) => a - b).join()
  let found = known.get(key)
  if (found === undefined) {
    const byRoute = new Map<string, Map<string, number[]>>()
    for (const { run, share } of side.values()) {
      const { route, way, starts, minutes } = runs[run]!
      const ways = byRoute.get(route) ?? new Map<string, number[]>()
      byRoute.set(route, ways.set(way, [...(ways.get(way) ?? []), ...starts.map((start) => start + share * minutes)]))
    }
    // Where both directions of one go the same way, it is often the same vehicle.
    const each = [...byRoute.values()].map((ways) => [...ways.values()].reduce((most, times) => (times.length > most.length ? times : most)))
    // One by itself is never less frequent for sharing the street.
    const every = [...each, each.flat()].flatMap((times) => hours.map((some) => everyIn(times, some) ?? Infinity))
    const least = Math.min(...every)
    known.set(key, (found = least < Infinity ? least : null))
  }
  return found
}
/** Neighboring pieces that are alike as one. */
function joined(pieces: readonly Drawn[]): Drawn[] {
  const out: Drawn[] = []
  const add = (piece: Drawn) => {
    const last = out.at(-1)
    if (last && last.to === piece.from && last.key === piece.key) last.to = piece.to
    else out.push({ ...piece })
  }
  pieces.forEach(add)
  for (const [i, one] of out.entries()) {
    const [before, after] = [out[i - 1], out[i + 1]]
    if (one.to - one.from < SHORT && before && after && before.to === one.from && one.to === after.from && before.key === after.key) Object.assign(one, { ...before, from: one.from, to: one.to })
  }
  const again = out.splice(0)
  again.forEach(add)
  return out
}

/** Finds the pieces beside one, by squares wide enough to hold them. */
function finder(all: readonly Piece[]): (piece: Piece) => Piece[] {
  const reach = PIECE_FT / 2 + 1
  const cell = (Math.hypot(reach, BESIDE_FT) / FT_PER_MI) / MI_PER_DEG
  const squares = new Map<number, Piece[]>()
  const wide = Math.max(0.1, Math.cos(((all[0]?.at[1] ?? 0) * Math.PI) / 180))
  const squareOf = ([lng, lat]: LngLat) => [Math.floor((lng * wide) / cell), Math.floor(lat / cell)] as const
  const keyOf = (x: number, y: number) => x * 0x1000000 + y
  for (const piece of all) {
    const key = keyOf(...squareOf(piece.at))
    const own = squares.get(key)
    if (own) own.push(piece)
    else squares.set(key, [piece])
  }
  return ({ at, heading }) => {
    const [x, y] = squareOf(at)
    const turn = (heading * Math.PI) / 180
    const found: Piece[] = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const one of squares.get(keyOf(x + dx, y + dy)) ?? []) {
      const [east, north] = [(one.at[0] - at[0]) * wide * MI_PER_DEG * FT_PER_MI, (one.at[1] - at[1]) * MI_PER_DEG * FT_PER_MI]
      const [ahead, beside] = [east * Math.sin(turn) + north * Math.cos(turn), east * Math.cos(turn) - north * Math.sin(turn)]
      if (Math.abs(ahead) <= reach && Math.abs(beside) <= BESIDE_FT) found.push(one)
    }
    return found
  }
}
