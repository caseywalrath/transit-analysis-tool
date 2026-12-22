// Joining several lines, or route features with their waypoints, into one.
import { distMi, MI_PER_DEG } from './paths.ts'
import type { LngLat } from './paths.ts'

/** About 1 m: a join this close is touching. */
export const COINCIDENT_MI = 0.000621
export const BRANCH_TOLERANCE_MI = 50 / 5280
export const LONG_CONNECTOR_MI = 0.25

const copy = (coords: readonly LngLat[]): LngLat[] => coords.map(([lng, lat]) => [lng, lat])

export interface Chain {
  /** `order[k]` is the input placed k-th, and `reversed[k]` whether it was flipped. */
  order: number[]
  reversed: boolean[]
  /** Straight gap between placed pieces k and k+1. */
  connectorsMi: number[]
}

/** Orders lines end to end, choosing the least total gap and then the fewest reversed lines. */
export function chainLines(lines: readonly LngLat[][], { coincidentMi = COINCIDENT_MI } = {}): Chain & { coords: LngLat[] } {
  const startOf = (i: number, flip: boolean) => lines[i]!.at(flip ? -1 : 0)!
  const endOf = (i: number, flip: boolean) => lines[i]!.at(flip ? 0 : -1)!

  // Tries every line in both directions as the start, then always appends the nearest remaining one.
  const greedy = (start: number, startFlipped: boolean) => {
    const order = [start]
    const reversed = [startFlipped]
    const connectorsMi: number[] = []
    const used = new Set(order)
    let total = 0
    let flips = startFlipped ? 1 : 0
    let end = endOf(start, startFlipped)
    while (order.length < lines.length) {
      let next = -1
      let flip = false
      let gap = Infinity
      for (let i = 0; i < lines.length; i++) {
        if (used.has(i)) continue
        for (const candidate of [false, true]) {
          const d = distMi(end, startOf(i, candidate))
          if (d < gap) {
            gap = d
            next = i
            flip = candidate
          }
        }
      }
      used.add(next)
      order.push(next)
      reversed.push(flip)
      connectorsMi.push(gap)
      total += gap
      if (flip) flips++
      end = endOf(next, flip)
    }
    return { order, reversed, connectorsMi, total, flips }
  }

  let best: ReturnType<typeof greedy> | undefined
  for (let start = 0; start < lines.length; start++) {
    for (const flipped of [false, true]) {
      const found = greedy(start, flipped)
      if (!best || found.total < best.total - 1e-9 || (Math.abs(found.total - best.total) <= 1e-9 && found.flips < best.flips)) best = found
    }
  }
  if (!best) return { order: [], reversed: [], connectorsMi: [], coords: [] }

  const { order, reversed, connectorsMi } = best
  const coords = order.flatMap((index, k) => {
    const piece = copy(lines[index]!)
    if (reversed[k]) piece.reverse()
    // A touching join drops the duplicate vertex; a real gap keeps both ends so the straight connector is drawn.
    return k > 0 && connectorsMi[k - 1]! < coincidentMi ? piece.slice(1) : piece
  })
  return { order, reversed, connectorsMi, coords }
}

export interface Branch {
  lineIndex: number
  end: 'start' | 'end'
  onLineIndex: number
  distanceMi: number
}

/** A Y or T junction: an end of one line near the interior of another. Ends that meet ends are ordinary joins. */
export function findBranch(lines: readonly LngLat[][], toleranceMi = BRANCH_TOLERANCE_MI): Branch | null {
  for (const [lineIndex, line] of lines.entries()) {
    if (!line.length) continue
    for (const end of ['start', 'end'] as const) {
      const p = line.at(end === 'start' ? 0 : -1)!
      const cosLat = Math.cos((p[1] * Math.PI) / 180)
      for (const [onLineIndex, other] of lines.entries()) {
        if (onLineIndex === lineIndex || other.length < 2) continue
        // Local planar miles centered on the endpoint.
        const points = other.map(([lng, lat]): [number, number] => [(lng - p[0]) * cosLat * MI_PER_DEG, (lat - p[1]) * MI_PER_DEG])
        const first = points[0]!
        const last = points.at(-1)!
        for (let s = 0; s < points.length - 1; s++) {
          const a = points[s]!
          const b = points[s + 1]!
          const vx = b[0] - a[0]
          const vy = b[1] - a[1]
          const len2 = vx * vx + vy * vy
          const t = len2 > 0 ? Math.max(0, Math.min(1, -(a[0] * vx + a[1] * vy) / len2)) : 0
          const nx = a[0] + t * vx
          const ny = a[1] + t * vy
          const distanceMi = Math.sqrt(nx * nx + ny * ny)
          if (distanceMi > toleranceMi) continue
          const atEnd = ([x, y]: [number, number]) => Math.sqrt((nx - x) * (nx - x) + (ny - y) * (ny - y)) <= toleranceMi
          if (atEnd(first) || atEnd(last)) continue
          return { lineIndex, end, onLineIndex, distanceMi }
        }
      }
    }
  }
  return null
}

export interface RoutePiece {
  coords: LngLat[]
  waypoints: LngLat[]
}

/** A join that does not touch; `k` indexes `connectorsMi`, so the caller can street-route it. */
export interface Gap {
  k: number
  from: LngLat
  to: LngLat
  mi: number
}

export interface RoutePlan extends Chain {
  gaps: Gap[]
  waypoints: LngLat[]
  pieces: RoutePiece[]
}

/** Orders and orients route features, joining their waypoints so a touching join never doubles a via-point. */
export function planRouteChain(items: readonly RoutePiece[]): RoutePlan {
  const { order, reversed, connectorsMi } = chainLines(items.map((item) => item.coords))
  const pieces = order.map((index, k) => {
    const coords = copy(items[index]!.coords)
    const waypoints = copy(items[index]!.waypoints)
    if (reversed[k]) {
      coords.reverse()
      waypoints.reverse()
    }
    return { coords, waypoints }
  })
  const waypoints: LngLat[] = []
  const gaps: Gap[] = []
  pieces.forEach((piece, k) => {
    let own = piece.waypoints
    if (k > 0) {
      const mi = connectorsMi[k - 1]!
      const coincident = mi < COINCIDENT_MI
      if (!coincident) gaps.push({ k: k - 1, from: [...pieces[k - 1]!.coords.at(-1)!], to: [...piece.coords[0]!], mi })
      if (own.length && waypoints.length && (coincident || distMi(waypoints.at(-1)!, own[0]!) < COINCIDENT_MI)) own = own.slice(1)
    }
    waypoints.push(...own)
  })
  return { order, reversed, connectorsMi, gaps, waypoints, pieces }
}

/** Routed connector coordinates by gap `k`. A gap without one stays a straight step. */
export type Connectors = Record<number, LngLat[]>

/** The joined vertex list. A vertex within about 1 m of the one before it is dropped at every join. */
export function assembleChain({ pieces, connectorsMi }: RoutePlan, connectors: Connectors = {}): LngLat[] {
  const out: LngLat[] = []
  const push = ([lng, lat]: LngLat, dedupe: boolean) => {
    if (dedupe && out.length && distMi(out.at(-1)!, [lng, lat]) < COINCIDENT_MI) return
    out.push([lng, lat])
  }
  pieces.forEach((piece, k) => {
    if (k > 0) {
      const connector = connectors[k - 1]
      if (connector && connector.length >= 2 && connectorsMi[k - 1]! >= COINCIDENT_MI) connector.forEach((c, j) => push(c, j === 0))
    }
    piece.coords.forEach((c, i) => push(c, i === 0 && k > 0))
  })
  return out
}

/** Plan and assemble in one step. */
export function routeChain(items: readonly RoutePiece[], connectors?: Connectors): Omit<RoutePlan, 'pieces'> & { coords: LngLat[] } {
  const plan = planRouteChain(items)
  const { order, reversed, connectorsMi, gaps, waypoints } = plan
  return { order, reversed, connectorsMi, gaps, waypoints, coords: assembleChain(plan, connectors) }
}
