// About how much land a map is of, before anything is worked out or downloaded. A result about a large network waits for Run.
import { isBoth, type Both } from './data/answering.ts'
import type { AdaQuestion } from './data/adaArea.ts'
import type { CoverageQuestion } from './data/answers.ts'
import type { DemandQuestion, FieldAsked } from './data/demand.ts'
import type { ParatransitQuestion } from './data/paratransit.ts'
import type { TimesQuestion } from './data/times.ts'
import { placesAlong } from './engines/areas.ts'
import { MI_PER_DEG, type LngLat } from './engines/paths.ts'
import { feeds as reading } from './feeds.ts'
import type { Around } from './project/around.ts'
import { kindOfMode } from './project/near.ts'
import type { FeedPart } from './project/routes.ts'

/** Square miles around transit routes and places from which a map takes noticeably long. A polygon is not held to it: someone chose its size. */
const WIDE_SQ_MI = 300
/** The same for how often transit comes, which looks at every transit route by itself. */
const WIDE_BY_ROUTE_SQ_MI = 150
/** Land is counted in squares this many miles wide. */
const SQUARE_MI = 0.25

const known = new WeakMap<object, number>()
type Sized = DemandQuestion | TimesQuestion | CoverageQuestion | AdaQuestion | ParatransitQuestion
/** What a question looks at: the places, and those of feeds. Null when a polygon says where. */
function landOf(question: Sized): Land | null {
  // What is near transit is worked out for all of it, also when only what is inside a polygon counts.
  if ('area' in question && 'transit' in question) {
    const { drawn, feeds } = question.transit
    return { arounds: drawn.flatMap(({ around, along }) => [around, ...along.map((one) => one.around)]), feeds: feeds && { feeds: feeds.feeds, near: feeds.near } }
  }
  if ('base' in question) return landOf(question.scenario ?? question.base)
  if ('gapSqMi' in question) {
    const { drawn, feeds, miles } = question
    const near = { miles }
    return { arounds: [{ paths: drawn.flatMap(({ patterns }) => patterns.map(({ path }) => ({ path, miles }))) }], feeds: feeds.length ? { feeds, near: { bus: near, rail: near } } : null }
  }
  const field = 'field' in question ? question.field : question
  return !field || field.area ? null : { arounds: field.around ? [field.around] : [], feeds: field.feeds }
}
/** Square miles when they are very many, and 'unknown' while a feed has not been read. */
export function wideMap(asked: Sized | Both<Sized> | null): number | 'unknown' | null {
  const question = asked && (isBoth(asked) ? asked.proposed : asked)
  if (!question) return null
  const size = known.get(question) ?? landAround(landOf(question))
  if (size === null) return 'unknown'
  known.set(question, size)
  return size > ('area' in question && 'transit' in question ? WIDE_BY_ROUTE_SQ_MI : WIDE_SQ_MI) ? size : null
}

interface Land {
  arounds: Partial<Around>[]
  feeds: (Partial<Pick<NonNullable<FieldAsked['feeds']>, 'stops'>> & { feeds: FeedPart[]; near: Record<'bus' | 'rail', { miles: number }> }) | null
}
/** Null while a feed has not been read. */
function landAround(land: Land | null): number | null {
  if (!land) return 0
  const { arounds, feeds } = land
  const squares = new Set<string>()
  const add = ([lng, lat]: LngLat, miles: number) => {
    const [high, row] = [SQUARE_MI / MI_PER_DEG, Math.floor((lat * MI_PER_DEG) / SQUARE_MI)]
    const reach = Math.floor(miles / SQUARE_MI)
    for (let dy = -reach; dy <= reach; dy++) {
      // As wide as those of its own row, so that places in one row share squares.
      const wide = high / Math.cos(((row + dy + 0.5) * high * Math.PI) / 180)
      const column = Math.floor(lng / wide)
      for (let dx = -reach; dx <= reach; dx++) if (Math.hypot(dx, dy) * SQUARE_MI <= miles) squares.add(`${column + dx},${row + dy}`)
    }
  }
  for (const { straight, walks, paths } of arounds) {
    for (const { at, miles } of straight ?? []) add(at, miles)
    for (const { places, miles } of walks ?? []) for (const { at } of places) add(at, miles)
    for (const { path, miles } of paths ?? []) for (const at of placesAlong(path, SQUARE_MI)) add(at, miles)
  }
  const { opened, failed } = reading.get()
  for (const { fileId, ids } of feeds?.stops ?? []) {
    const feed = opened[fileId]
    if (feed === undefined && !failed[fileId]) return null
    const wanted = new Set(ids)
    for (const { id, at } of feed?.stops ?? []) if (wanted.has(id)) add(at, feeds!.near.bus.miles)
  }
  for (const { fileId, only, without } of feeds?.feeds ?? []) {
    const feed = opened[fileId]
    if (feed === undefined && !failed[fileId]) return null
    if (!feed) continue
    const [wanted, out] = [only && new Set(only), new Set(without)]
    const isIn = feed.routes.map(({ id }) => (wanted?.has(id) ?? true) && !out.has(id))
    for (const { at, routes } of feed.stops) {
      const own = routes.filter((route) => isIn[route])
      if (own.length) add(at, feeds!.near[own.some((route) => kindOfMode(feed.routes[route]!.mode) === 'rail') ? 'rail' : 'bus'].miles)
    }
  }
  return squares.size * SQUARE_MI ** 2
}
