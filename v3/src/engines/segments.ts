// A transit route in stretches, each with the service that the residents and jobs around it support, what runs there, and its share of the hours.
import { demandOf, supportedBy, type Support } from './demand.ts'
import { everyBothWays, type Hours } from './frequency.ts'
import { distFt, nearestOnSegment, type LngLat } from './paths.ts'

/** A stretch is looked at in pieces at least this long, from stop to stop. A shorter one has too few census blocks to say anything. */
export const PIECE_FT = 2640
/** Whether a stop is on the path, for the two sides of a pair of one-way streets. */
export const ON_FT = 1000
/** Of two places on a path that are about as close to a stop, a trip is at the next one. */
const ABOUT_FT = 100

/** Stops farther apart than this have a stretch between them that serves nobody, such as a highway. */
export const GAP_FT = 2 * 5280

export interface Part { from: number; to: number; /** Without stops. */ isGap?: true }
/** Where a path is cut: at its start, at the first stop after each piece is long enough, and at its end. What is around a stop reaches `near` along it, so that a long way without stops is a piece of its own. */
export function partsOf(stops: readonly number[], length: number, near = 0): Part[] {
  const sorted = [...stops].sort((a, b) => a - b)
  const parts: Part[] = []
  const cut = (from: number, to: number) => {
    let start = from
    for (const stop of sorted) if (stop < to && stop - start >= PIECE_FT && to - stop >= PIECE_FT / 2) { parts.push({ from: start, to: stop }); start = stop }
    parts.push({ from: start, to })
  }
  let start = 0
  sorted.slice(1).forEach((stop, i) => {
    const gap = stop - sorted[i]!
    if (gap <= GAP_FT) return
    const [from, to] = [sorted[i]! + Math.min(near, gap / 4), stop - Math.min(near, gap / 4)]
    if (from > start) cut(start, from)
    parts.push({ from, to, isGap: true })
    start = to
  })
  if (length > start) cut(start, length)
  return parts
}

export interface People { residents: number; jobs: number; acres: number }
export interface Piece extends People, Part {}
/** Residents and jobs to an acre, a job counting as in `demandOf`. */
export const densityOn = ({ residents, jobs, acres }: People): number => (acres > 0 ? demandOf(residents, jobs) / acres : 0)
/** What a stretch without stops supports is not a question. */
export interface Stretch extends Piece { supports: number | null }
const added = (a: Piece, b: Piece): Piece => ({ from: a.from, to: b.to, residents: a.residents + b.residents, jobs: a.jobs + b.jobs, acres: a.acres + b.acres })
/**
 * Neighbors that support the same are one stretch. Then the shortest one under the least length joins the neighbor nearest to it in what it
 * supports, and what they support together is worked out again, until none is too short. One without stops stays as it is.
 */
export function stretchesOf(pieces: readonly Piece[], limits: readonly Support[], least: number): Stretch[] {
  const classed = (piece: Piece): Stretch => ({ ...piece, supports: piece.isGap ? null : supportedBy(densityOn(piece), limits) })
  const all = pieces.map(classed)
  const joinAlike = () => {
    for (let i = all.length - 1; i > 0; i--) if (all[i]!.supports !== null && all[i]!.supports === all[i - 1]!.supports) all.splice(i - 1, 2, { ...added(all[i - 1]!, all[i]!), supports: all[i]!.supports })
  }
  joinAlike()
  while (all.length > 1) {
    const canJoin = (i: number) => all[i] !== undefined && all[i].supports !== null
    const lengthOf = (i: number) => (canJoin(i) && (canJoin(i - 1) || canJoin(i + 1)) ? all[i]!.to - all[i]!.from : Infinity)
    const short = all.reduce((best, _, i) => (lengthOf(i) < lengthOf(best) ? i : best), 0)
    if (lengthOf(short) >= least - 1) break
    const off = (i: number) => (canJoin(i) ? Math.abs(all[i]!.supports! - all[short]!.supports!) : Infinity)
    const first = off(short - 1) <= off(short + 1) ? short - 1 : short
    all.splice(first, 2, classed(added(all[first]!, all[first + 1]!)))
    joinAlike()
  }
  return all
}

/** How far along a path each stop of a trip is, in feet. Null for one that is not on it. The trip may go either way along it. */
export function placesOn(path: readonly LngLat[], stops: readonly LngLat[]): (number | null)[] {
  const edges = path.slice(1).map((end, i) => ({ start: path[i]!, end, length: distFt(path[i]!, end) }))
  const close = stops.map((stop) => {
    let before = 0
    const all = edges.map(({ start, end, length }) => { const { t, distFt: away } = nearestOnSegment(stop, start, end); const one = { along: before + t * length, away }; before += length; return one })
    const least = all.reduce((best, { away }) => Math.min(best, away), Infinity)
    return least > ON_FT ? [] : all.filter(({ away }) => away <= least + ABOUT_FT)
  })
  const nearest = (one: { along: number; away: number }[]) => one.reduce<{ along: number; away: number } | null>((best, place) => (best && best.away <= place.away ? best : place), null)?.along ?? null
  const plain = close.map(nearest)
  const on = plain.flatMap((place) => place ?? [])
  // Up or down the path, as most of its steps go.
  const isBack = on.slice(1).reduce((sum, place, i) => sum + Math.sign(place - on[i]!), 0) < 0
  const found: (number | null)[] = []
  let last = isBack ? Infinity : -Infinity
  for (const [i, choices] of close.entries()) {
    const ahead = choices.filter(({ along }) => (isBack ? along <= last + 1 : along >= last - 1))
    // The next pass of a street that it rides twice, and not the last one.
    const start = ahead.reduce<number | null>((best, { along }) => (best === null || (isBack ? along > best : along < best) ? along : best), null)
    const place = start === null ? plain[i]! : nearest(ahead.filter(({ along }) => Math.abs(along - start) <= 2 * ON_FT))
    if (place !== null) last = place
    found.push(place)
  }
  return found
}

/** The trips of one pattern, with where along the path it is at each stop and the minutes to there. */
export interface RunOn { way: string; starts: readonly number[]; /** Of a year. */ trips: number; places: readonly (number | null)[]; after: readonly number[] }
const shared = (a: number, b: number, from: number, to: number) => Math.max(0, Math.min(Math.max(a, b), to) - Math.max(Math.min(a, b), from))
/** Minutes until a trip is in the middle of a stretch, or null when it rides less than half of it. */
function minutesTo({ places, after }: RunOn, from: number, to: number): number | null {
  const middle = (from + to) / 2
  let [rode, minutes, off] = [0, 0, Infinity]
  places.slice(1).forEach((place, i) => {
    const before = places[i]!
    if (before === null || place === null || !shared(before, place, from, to)) return
    rode += shared(before, place, from, to)
    const at = Math.min(Math.max(before, place), Math.max(Math.min(before, place), middle))
    if (Math.abs(at - middle) < off) [off, minutes] = [Math.abs(at - middle), after[i]! + (after[i + 1]! - after[i]!) * (at - before) / (place - before)]
  })
  return rode >= (to - from) / 2 ? minutes : null
}
/** Minutes between trips on a stretch, those of every pattern that rides at least half of it taken together: the average of both directions. */
export function everyOn(runs: readonly RunOn[], { from, to }: Pick<Piece, 'from' | 'to'>, when: { parts: readonly number[]; hours: Hours | null }): number | null {
  const ways = new Map<string, { starts: readonly number[]; minutes: number }[]>()
  for (const run of runs) {
    const minutes = run.starts.length ? minutesTo(run, from, to) : null
    if (minutes !== null) ways.set(run.way, [...ways.get(run.way) ?? [], { starts: run.starts, minutes }])
  }
  // The time of day is that at the start of the route, as in every table, and only trips that start farther along are later.
  return everyBothWays([...ways.values()].map((own) => { const least = own.reduce((best, { minutes }) => Math.min(best, minutes), Infinity); return own.flatMap(({ starts, minutes }) => starts.map((start) => start + minutes - least)) }), when)
}
/** The share of all time in service that is spent on each stretch. The rest is off the path. */
export function timeOn(runs: readonly RunOn[], stretches: readonly Pick<Piece, 'from' | 'to'>[]): number[] {
  const spent = stretches.map(() => 0)
  let all = 0
  for (const { trips, places, after } of runs) {
    for (let i = 1; i < places.length; i++) {
      const [a, b, minutes] = [places[i - 1]!, places[i]!, trips * Math.max(0, after[i]! - after[i - 1]!)]
      all += minutes
      if (a === null || b === null) continue
      const length = Math.abs(b - a)
      stretches.forEach(({ from, to }, k) => { spent[k]! += minutes * (length > 1 ? shared(a, b, from, to) / length : a >= from && (a < to || k === stretches.length - 1) ? 1 : 0) })
    }
  }
  return spent.map((one) => (all > 0 ? one / all : 0))
}

/** Finds how far along a path the place nearest to a point is and how far away it is, in feet. Quick, for thousands of points close to it. */
export function nearestOn(path: readonly LngLat[]): (point: LngLat) => { along: number; away: number } {
  const [lng, lat] = path[0]!
  const [perLng, perLat] = [distFt([lng, lat], [lng + 0.01, lat]) * 100, distFt([lng, lat], [lng, lat + 0.01]) * 100]
  const flat = path.map(([x, y]) => [(x - lng) * perLng, (y - lat) * perLat] as const)
  let before = 0
  const edges = flat.slice(1).map(([x, y], i) => {
    const [ax, ay] = flat[i]!
    const [dx, dy, real] = [x - ax, y - ay, distFt(path[i]!, path[i + 1]!)]
    const edge = { ax, ay, dx, dy, square: dx * dx + dy * dy, before, real }
    before += real
    return edge
  })
  return ([pointLng, pointLat]) => {
    const [px, py] = [(pointLng - lng) * perLng, (pointLat - lat) * perLat]
    let [least, on] = [Infinity, 0]
    for (const { ax, ay, dx, dy, square, before: start, real } of edges) {
      const t = square > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / square)) : 0
      const away = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
      if (away < least) [least, on] = [away, start + t * real]
    }
    return { along: on, away: Math.sqrt(least) }
  }
}
