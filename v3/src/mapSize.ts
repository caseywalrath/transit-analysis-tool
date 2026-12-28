// About how much land a map is of, before anything is worked out or downloaded. A result about a large network waits for Run.
import { isBoth, type Both } from './data/answering.ts'
import type { DemandQuestion, FieldAsked } from './data/demand.ts'
import type { TimesQuestion } from './data/times.ts'
import { placesAlong } from './engines/areas.ts'
import { MI_PER_DEG, type LngLat } from './engines/paths.ts'
import { feeds as reading } from './feeds.ts'
import { kindOfMode } from './project/near.ts'

/** Square miles around transit routes and places from which a map takes noticeably long. A polygon is not held to it: someone chose its size. */
const WIDE_SQ_MI = 300
/** Land is counted in squares this many miles wide. */
const SQUARE_MI = 0.25

const known = new WeakMap<object, number>()
/** Square miles when they are very many, and 'unknown' while a feed has not been read. */
export function wideMap(question: DemandQuestion | TimesQuestion | Both<DemandQuestion | TimesQuestion> | null): number | 'unknown' | null {
  const field = question && (isBoth(question) ? question.proposed : question)
  const asked = field && ('field' in field ? field.field : field)
  if (!asked || asked.area) return null
  const size = known.get(asked) ?? landAround(asked)
  if (size === null) return 'unknown'
  known.set(asked, size)
  return size > WIDE_SQ_MI ? size : null
}

/** Null while a feed has not been read. */
function landAround({ around, feeds }: FieldAsked): number | null {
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
  for (const { at, miles } of around?.straight ?? []) add(at, miles)
  for (const { places, miles } of around?.walks ?? []) for (const { at } of places) add(at, miles)
  for (const { path, miles } of around?.paths ?? []) for (const at of placesAlong(path, SQUARE_MI)) add(at, miles)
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
