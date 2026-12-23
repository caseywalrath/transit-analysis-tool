// The walking network: corners, the stretches of street and path between them, and how far each corner is from somewhere.
// The current app does this in js/core/road-network.js; test/near.test.ts checks this against its recorded answers.
import { planarizeConnectors } from './connectorGraph.ts'
import { distMi, nearestOnSegment, FT_PER_MI, MI_PER_DEG, type LngLat } from './paths.ts'
import { nodeTier, roadTier } from './walkCost.ts'

/** A street or path in OpenStreetMap. */
export interface Way {
  id: number
  /** Its `highway` value. */
  kind: string
  /** Its `foot` value, when it has one. */
  foot?: string
  name?: string
  path: LngLat[]
}
export interface WalkLink { id: string; path: LngLat[] }

export interface Streets {
  ways: readonly Way[]
  /** Where each corner is. Any point of a way counts as one. */
  corners: LngLat[]
  /** One entry for each stretch: its two corners, its miles, and its way, or -1 on a walk link. */
  from: Int32Array
  to: Int32Array
  miles: Float64Array
  way: Int32Array
  closed: Uint8Array
  /** The stretches at corner c are `touching[starts[c]]` to `touching[starts[c + 1] - 1]`. */
  starts: Int32Array
  touching: Int32Array
}

/** How far from a street a place can be and still start a walk there. */
export const MAX_SNAP_MI = 0.5 / 1.609344
/** How far a walk link's end can be from the street it joins. */
const LINK_REACH_KM = 0.01524
const LINK_CELL = 0.002

const WALKABLE = new Set(['yes', 'designated', 'permissive'])
const NO_WALKING = new Set(['motorway', 'trunk', 'motorway_link', 'trunk_link'])
const PATHS = new Set(['footway', 'path', 'steps', 'pedestrian', 'cycleway'])
export const isWalkable = ({ kind, foot = '' }: Way): boolean => WALKABLE.has(foot) || (foot !== 'no' && !NO_WALKING.has(kind))

interface Stretch { a: LngLat; b: LngLat; way: number; closed: boolean }

export function buildStreets(ways: readonly Way[], { closed = new Set<number>(), links = [] }: { closed?: ReadonlySet<number>; links?: readonly WalkLink[] } = {}): Streets {
  const plain: Stretch[] = []
  ways.forEach((one, way) => {
    const isClosed = !isWalkable(one) || closed.has(one.id)
    for (let i = 1; i < one.path.length; i++) plain.push({ a: one.path[i - 1]!, b: one.path[i]!, way, closed: isClosed })
  })
  const stretches = links.length ? withLinks(ways, plain, links) : plain

  // Points this close are one corner, the way streets that meet share a point.
  const seen = new Map<string, number>()
  const corners: LngLat[] = []
  const cornerAt = (at: LngLat): number => {
    const key = cornerKey(at)
    let corner = seen.get(key)
    if (corner === undefined) {
      seen.set(key, corner = corners.length)
      corners.push(at)
    }
    return corner
  }
  const count = stretches.length
  const streets = { ways, corners, from: new Int32Array(count), to: new Int32Array(count), miles: new Float64Array(count), way: new Int32Array(count), closed: new Uint8Array(count) }
  stretches.forEach(({ a, b, way, closed: isClosed }, i) => {
    streets.from[i] = cornerAt(a)
    streets.to[i] = cornerAt(b)
    streets.miles[i] = distMi(a, b)
    streets.way[i] = way
    streets.closed[i] = isClosed ? 1 : 0
  })
  const starts = new Int32Array(corners.length + 1)
  for (let i = 0; i < count; i++) {
    starts[streets.from[i]! + 1]!++
    starts[streets.to[i]! + 1]!++
  }
  for (let c = 0; c < corners.length; c++) starts[c + 1]! += starts[c]!
  const touching = new Int32Array(count * 2)
  const next = starts.slice()
  for (let i = 0; i < count; i++) {
    touching[next[streets.from[i]!]!++] = i
    touching[next[streets.to[i]!]!++] = i
  }
  return { ...streets, starts, touching }
}
export const cornerKey = ([lng, lat]: LngLat): string => `${lng.toFixed(6)},${lat.toFixed(6)}`

/** Joins walk links to the streets they cross or end at. Cut pieces of a street stay what the street is. */
function withLinks(ways: readonly Way[], stretches: Stretch[], links: readonly WalkLink[]): Stretch[] {
  // Only what is near a link can be cut by it.
  const cells = new Set<string>()
  const eachCell = (a: LngLat, b: LngLat, edge: number, visit: (cell: string) => void) => {
    for (let x = Math.floor(Math.min(a[0], b[0]) / LINK_CELL) - edge; x <= Math.floor(Math.max(a[0], b[0]) / LINK_CELL) + edge; x++) {
      for (let y = Math.floor(Math.min(a[1], b[1]) / LINK_CELL) - edge; y <= Math.floor(Math.max(a[1], b[1]) / LINK_CELL) + edge; y++) visit(`${x},${y}`)
    }
  }
  for (const { path } of links) for (let i = 1; i < path.length; i++) eachCell(path[i - 1]!, path[i]!, 1, (cell) => cells.add(cell))
  const isNear = ({ a, b }: Stretch) => {
    let near = false
    eachCell(a, b, 0, (cell) => { near ||= cells.has(cell) })
    return near
  }
  const candidates = stretches.flatMap((one, segId) => (isNear(one) ? [{ segId, coords: [one.a, one.b] as [LngLat, LngLat], pedBlocked: one.closed, userExcluded: one.closed && isWalkable(ways[one.way]!) }] : []))
  const { addEdges, removeSegIds } = planarizeConnectors(links.map(({ id, path }) => ({ id, coords: path })), candidates, { snapToleranceKm: LINK_REACH_KM, weldVertices: true, splitCrossings: true })
  const removed = new Set(removeSegIds.map(Number))
  return [
    ...stretches.filter((_, i) => !removed.has(i)),
    ...addEdges.map(({ coords: [a, b], kind, srcId }) => (kind === 'split' ? { ...stretches[srcId as number]!, a, b } : { a, b, way: -1, closed: false })),
  ]
}

// ---- Nearest street ----

/** Where a place meets the street nearest to it. */
export interface Snap { stretch: number; at: LngLat; milesTo: [from: number, to: number] }

const SNAP_CELL = MAX_SNAP_MI / MI_PER_DEG
const grids = new WeakMap<Streets, { wide: number; cells: Map<number, number[]> }>()
const ROW = 1e6
/** Stretches by the square they pass through, each about as wide as the farthest a street can be. */
function gridOf(streets: Streets) {
  let grid = grids.get(streets)
  if (grid) return grid
  const { corners, from, to, closed } = streets
  const wide = SNAP_CELL / Math.cos(((corners[0]?.[1] ?? 0) * Math.PI) / 180)
  const cells = new Map<number, number[]>()
  for (let i = 0; i < from.length; i++) {
    if (closed[i]) continue
    const [[ax, ay], [bx, by]] = [corners[from[i]!]!, corners[to[i]!]!]
    for (let x = Math.floor(Math.min(ax, bx) / wide); x <= Math.floor(Math.max(ax, bx) / wide); x++) {
      for (let y = Math.floor(Math.min(ay, by) / SNAP_CELL); y <= Math.floor(Math.max(ay, by) / SNAP_CELL); y++) {
        const cell = cells.get(x * ROW + y)
        if (cell) cell.push(i)
        else cells.set(x * ROW + y, [i])
      }
    }
  }
  grids.set(streets, grid = { wide, cells })
  return grid
}

/** Null when nothing walkable is within about a third of a mile. */
export function snapToStreet(streets: Streets, at: LngLat): Snap | null {
  const { wide, cells } = gridOf(streets)
  const { corners, from, to } = streets
  const [x, y] = [Math.floor(at[0] / wide), Math.floor(at[1] / SNAP_CELL)]
  let best = { stretch: -1, t: 0, distFt: MAX_SNAP_MI * FT_PER_MI }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (const stretch of cells.get((x + dx) * ROW + y + dy) ?? []) {
        const found = nearestOnSegment(at, corners[from[stretch]!]!, corners[to[stretch]!]!)
        if (found.distFt < best.distFt) best = { stretch, ...found }
      }
    }
  }
  if (best.stretch < 0) return null
  const [a, b] = [corners[from[best.stretch]!]!, corners[to[best.stretch]!]!]
  const on: LngLat = [a[0] + (b[0] - a[0]) * best.t, a[1] + (b[1] - a[1]) * best.t]
  return { stretch: best.stretch, at: on, milesTo: [distMi(on, a), distMi(on, b)] }
}

// ---- Walking ----

/** What crossing a street costs, in miles that could have been walked meanwhile. */
export interface Delays { major: number; minor: number }
const delaysAt = new WeakMap<Streets, Uint8Array>()
/** 2 at corners of major streets, 1 at others, 0 where nothing is crossed: at a bend, or where only paths meet. */
function crossingsOf(streets: Streets): Uint8Array {
  let tiers = delaysAt.get(streets)
  if (tiers) return tiers
  const { ways, corners, starts, touching, way } = streets
  tiers = new Uint8Array(corners.length)
  for (let c = 0; c < corners.length; c++) {
    if (starts[c + 1]! - starts[c]! < 3) continue
    const kinds: string[] = []
    for (let i = starts[c]!; i < starts[c + 1]!; i++) kinds.push(ways[way[touching[i]!]!]?.kind ?? 'path')
    if (kinds.every((kind) => PATHS.has(kind))) continue
    tiers[c] = nodeTier(kinds) === 'major' ? 2 : 1
  }
  delaysAt.set(streets, tiers)
  return tiers
}

export interface Walk {
  /** Miles to each corner, Infinity beyond the limit. */
  miles: Float64Array
  /** The corners within the limit, in order: few of those of a whole city. */
  reached: number[]
  /** Where each place starts, or null when it is not near a street. */
  snaps: (Snap | null)[]
}
/** The stretches that meet a corner within the limit, in order. */
function stretchesOf({ starts, touching }: Streets, { reached }: Walk): Int32Array {
  const found = new Set<number>()
  for (const corner of reached) for (let i = starts[corner]!; i < starts[corner + 1]!; i++) found.add(touching[i]!)
  return Int32Array.from(found).sort()
}

/** The shortest walk to every corner from the nearest of some places. */
export function walkFrom(streets: Streets, places: readonly LngLat[], limit: number, delays?: Delays): Walk {
  const { corners, from, to, miles: lengths, closed, starts, touching } = streets
  const miles = new Float64Array(corners.length).fill(Infinity)
  const tiers = delays && (delays.major || delays.minor) ? crossingsOf(streets) : null
  const queue = createQueue()
  const reached: number[] = []
  const reach = (corner: number, distance: number) => {
    const total = distance + (tiers?.[corner] ? (tiers[corner] === 2 ? delays!.major : delays!.minor) : 0)
    if (total > limit || total >= miles[corner]!) return
    if (miles[corner] === Infinity) reached.push(corner)
    miles[corner] = total
    queue.push(total, corner)
  }
  const snaps = places.map((at) => snapToStreet(streets, at))
  for (const snap of snaps) {
    if (!snap) continue
    reach(from[snap.stretch]!, snap.milesTo[0])
    reach(to[snap.stretch]!, snap.milesTo[1])
  }
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [distance, corner] = next
    if (distance > miles[corner]!) continue
    for (let i = starts[corner]!; i < starts[corner + 1]!; i++) {
      const stretch = touching[i]!
      if (!closed[stretch]) reach(from[stretch] === corner ? to[stretch]! : from[stretch]!, distance + lengths[stretch]!)
    }
  }
  return { miles, reached: reached.sort((a, b) => a - b), snaps }
}

/** Gives back the smallest number first. */
function createQueue() {
  const heap: [distance: number, corner: number][] = []
  return {
    push(distance: number, corner: number) {
      let i = heap.length
      heap.push([distance, corner])
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (heap[parent]![0] <= distance) break
        heap[i] = heap[parent]!
        i = parent
      }
      heap[i] = [distance, corner]
    },
    pop() {
      const [first, last] = [heap[0], heap.pop()]
      if (!heap.length || !last) return first
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= heap.length) break
        if (child + 1 < heap.length && heap[child + 1]![0] < heap[child]![0]) child++
        if (heap[child]![0] >= last[0]) break
        heap[i] = heap[child]!
        i = child
      }
      heap[i] = last
      return first
    },
  }
}

/** Places along every stretch that was reached, with the miles to each, for tracing the area around them. */
export function samplesOf(streets: Streets, walk: Walk, limit: number, step: number): Float64Array {
  const { miles, reached, snaps } = walk
  const { corners, from, to, miles: lengths, closed } = streets
  const out: number[] = []
  for (const c of reached) if (miles[c]! <= limit) out.push(corners[c]![0], corners[c]![1], miles[c]!)
  for (const i of stretchesOf(streets, walk)) {
    const [atA, atB, length] = [miles[from[i]!]!, miles[to[i]!]!, lengths[i]!]
    if (closed[i] || (atA === Infinity && atB === Infinity)) continue
    const [a, b] = [corners[from[i]!]!, corners[to[i]!]!]
    const parts = Math.ceil(length / step)
    for (let part = 1; part < parts; part++) {
      const share = part / parts
      const cost = Math.min(atA + length * share, atB + length * (1 - share))
      if (cost <= limit) out.push(a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, cost)
    }
  }
  // A walk starts partway along a stretch, which its two ends alone would make look twice as far.
  for (const snap of snaps) {
    if (!snap) continue
    out.push(...snap.at, 0)
    ;[from, to].forEach((ends, side) => {
      const [end, length] = [corners[ends[snap.stretch]!]!, snap.milesTo[side]!]
      const far = Math.min(length, limit)
      const parts = Math.ceil(far / step)
      for (let part = 1; part <= parts; part++) {
        const walked = (far * part) / parts
        out.push(snap.at[0] + ((end[0] - snap.at[0]) * walked) / length, snap.at[1] + ((end[1] - snap.at[1]) * walked) / length, walked)
      }
    })
  }
  return Float64Array.from(out)
}

export interface Walked { id: number; name?: string; isMajor: boolean; closed: boolean; paths: LngLat[][] }
/** The streets that were walked, whole stretches only, and the closed ones that meet them. */
export function walkedStreets(streets: Streets, walk: Walk, closed: ReadonlySet<number>): Walked[] {
  const { miles } = walk
  const found = new Map<number, Walked>()
  const { ways, corners, from, to, way } = streets
  for (const i of stretchesOf(streets, walk)) {
    const one = ways[way[i]!]
    if (!one) continue
    const isClosed = closed.has(one.id)
    const [a, b] = [miles[from[i]!]! < Infinity, miles[to[i]!]! < Infinity]
    if (isClosed ? !a && !b : streets.closed[i] || !a || !b) continue
    let street = found.get(one.id)
    if (!street) found.set(one.id, street = { id: one.id, ...(one.name && { name: one.name }), isMajor: roadTier(one.kind) === 'major', closed: isClosed, paths: [] })
    const [start, end] = [corners[from[i]!]!, corners[to[i]!]!]
    const last = street.paths.at(-1)
    if (last?.at(-1) === start) last.push(end)
    else street.paths.push([start, end])
  }
  return [...found.values()]
}
