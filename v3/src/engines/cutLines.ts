// Cutting lines and route features: finding the place, cutting there, and putting pieces back.
import { alongMi, distFt, lengthMi, nearestOnSegment } from './paths.ts'
import type { Cut, LngLat } from './paths.ts'

const EPS_T = 1e-9

export interface CutPoint extends Cut {
  point: LngLat
}
export interface Located extends CutPoint {
  distFt: number
  alongMi: number
  totalMi: number
}

const round7 = (v: number) => Math.round(v * 1e7) / 1e7
const lerp = (a: LngLat, b: LngLat, t: number): LngLat => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const clampT = (t: number) => Math.max(0, Math.min(1, t || 0))
const posOf = ({ segIndex, t }: Cut) => segIndex + t
const copy = (coords: readonly LngLat[]): LngLat[] => coords.map(([lng, lat]) => [lng, lat])

/** The stored coordinate of a cut: rounded so both pieces share it exactly. */
const pointAt = (coords: readonly LngLat[], { segIndex, t }: Cut): LngLat => {
  const [lng, lat] = lerp(coords[segIndex]!, coords[segIndex + 1]!, t)
  return [round7(lng), round7(lat)]
}

/**
 * Nearest place on the line. `hintSegIndex` wins when within 30 ft of the best, so a line passing the same spot
 * twice uses the stretch clicked. Only places at or after `fromPos` (segIndex + t) are considered.
 */
export function locate(
  coords: readonly LngLat[],
  at: LngLat | { lng: number; lat: number } | null,
  hintSegIndex?: number,
  fromPos = -1
): Located | null {
  if (coords.length < 2 || !at) return null
  const p: LngLat = Array.isArray(at) ? at : [at.lng, at.lat]
  let best: (Cut & { distFt: number }) | undefined
  let hinted: typeof best
  for (let i = 0; i < coords.length - 1; i++) {
    if (fromPos >= 0 && i + 1 < fromPos) continue
    let { t, distFt: d } = nearestOnSegment(p, coords[i]!, coords[i + 1]!)
    if (fromPos >= 0 && i + t < fromPos) {
      t = fromPos - i
      d = distFt(p, lerp(coords[i]!, coords[i + 1]!, t))
    }
    const candidate = { segIndex: i, t, distFt: d }
    if (!best || d < best.distFt - 1e-9) best = candidate
    if (i === hintSegIndex) hinted = candidate
  }
  if (!best) return null
  let pick = hinted && hinted.distFt <= best.distFt + 30 ? hinted : best
  // A cut at the very end of a segment is the start of the next.
  if (pick.t >= 1 - EPS_T && pick.segIndex < coords.length - 2) pick = { segIndex: pick.segIndex + 1, t: 0, distFt: pick.distFt }
  const { segIndex, t } = pick
  return { segIndex, t, point: pointAt(coords, pick), distFt: pick.distFt, alongMi: alongMi(coords, pick), totalMi: lengthMi(coords) }
}

/** Moves a cut onto its segment's nearer vertex when that vertex is within `maxFt`. */
export function snapToVertex(coords: readonly LngLat[], loc: CutPoint | null, maxFt: number): (CutPoint & { snapped: boolean }) | null {
  if (!loc) return null
  const { segIndex, t, point } = loc
  const a = coords[segIndex]!
  const b = coords[segIndex + 1]!
  const [lng, lat] = t > 0.5 ? b : a
  if (distFt(lerp(a, b, t), [lng, lat]) > maxFt) return { segIndex, t, point, snapped: false }
  const vertex = t > 0.5 ? segIndex + 1 : segIndex
  if (vertex > coords.length - 2) return { segIndex: coords.length - 2, t: 1, point: [lng, lat], snapped: true }
  return { segIndex: vertex, t: 0, point: [lng, lat], snapped: true }
}

/** Sorted cuts strictly inside the line, without duplicates, so no piece has zero length. */
const inside = <T extends { pos: number }>(cuts: T[], segments: number): T[] =>
  cuts
    .filter(({ pos }) => pos > EPS_T && pos < segments - EPS_T)
    .sort((a, b) => a.pos - b.pos)
    .filter((cut, i, sorted) => i === 0 || cut.pos - sorted[i - 1]!.pos > EPS_T)

/** The pieces left by cutting at each place, in line order. A cut on a vertex adds no vertex; cuts at the ends do nothing. */
export function cutAt(coords: readonly LngLat[], cuts: readonly Cut[]): LngLat[][] {
  if (coords.length < 2) return []
  const n = coords.length
  const usable = cuts.filter(({ segIndex }) => segIndex >= 0 && segIndex <= n - 2)
  const norm = inside(
    usable.map(({ segIndex, t: raw }): { pos: number; vertex?: number; seg?: number; t?: number } => {
      const t = clampT(raw)
      if (t <= EPS_T) return { pos: segIndex, vertex: segIndex }
      if (t >= 1 - EPS_T) return { pos: segIndex + 1, vertex: segIndex + 1 }
      return { pos: segIndex + t, seg: segIndex, t }
    }),
    n - 1
  )

  const pieces: LngLat[][] = []
  let current = copy(coords.slice(0, 1))
  let k = 0
  const startPiece = ([lng, lat]: LngLat) => {
    pieces.push(current)
    current = [[lng, lat]]
    k++
  }
  for (let i = 0; i < n - 1; i++) {
    while (norm[k]?.seg === i) {
      const p = pointAt(coords, { segIndex: i, t: norm[k]!.t! })
      current.push(p)
      startPiece(p)
    }
    const [lng, lat] = coords[i + 1]!
    current.push([lng, lat])
    if (norm[k]?.vertex === i + 1) startPiece([lng, lat])
  }
  if (current.length >= 2) pieces.push(current)
  return pieces
}

/**
 * The waypoints for each piece from `cutAt`. The cut point ends one list and starts the next, and replaces any
 * waypoint within 3 ft of it. Waypoints are placed searching forward, so a self-overlapping route keeps its order.
 */
export function partitionWaypoints(coords: readonly LngLat[], waypoints: readonly LngLat[], cuts: readonly Cut[]): LngLat[][] {
  const at = inside(
    cuts.map(({ segIndex, t }) => {
      const cut = { segIndex, t: clampT(t) }
      return { ...cut, pos: posOf(cut) }
    }),
    coords.length - 1
  ).map((cut) => ({ pos: cut.pos, point: pointAt(coords, cut) }))

  const out: LngLat[][] = [[]]
  let prev = 0
  let k = 0
  const passCut = () => {
    const [lng, lat] = at[k]!.point
    out[k]!.push([lng, lat])
    out.push([[lng, lat]])
    k++
  }
  for (const w of waypoints) {
    const loc = locate(coords, w, undefined, prev)
    const pos = loc ? posOf(loc) : prev
    prev = pos
    while (k < at.length && pos > at[k]!.pos + EPS_T) passCut()
    const nearCut = [at[k], at[k - 1]].some((cut) => cut && (distFt(w, cut.point) < 3 || Math.abs(pos - cut.pos) < EPS_T))
    if (!nearCut) out[k]!.push([w[0], w[1]])
  }
  while (k < at.length) passCut()
  return out
}

/** Joins two coordinate or waypoint lists end to start, dropping a duplicate join vertex (within 3.3 ft). */
export function joinPieces(first: readonly LngLat[], second: readonly LngLat[]): LngLat[] {
  const a = copy(first)
  const b = copy(second)
  if (a.length && b.length && distFt(a.at(-1)!, b[0]!) < 3.3) b.shift()
  return a.concat(b)
}

/** The stretch of the line between two cuts, given in either order. */
export function sectionBetween(coords: readonly LngLat[], c1: Cut, c2: Cut): LngLat[] {
  if (coords.length < 2) return []
  const [a, b] = posOf(c1) <= posOf(c2) ? [c1, c2] : [c2, c1]
  const end = (cut: Cut) => pointAt(coords, { segIndex: cut.segIndex, t: clampT(cut.t) })
  const between = copy(coords).filter((_, i) => i > a.segIndex && i <= b.segIndex && i > posOf(a) + EPS_T && i < posOf(b) - EPS_T)
  return [end(a), ...between, end(b)]
}

export interface Section {
  pieces: LngLat[][]
  waypoints: LngLat[][] | null
  /** Index in `pieces` of the stretch between the two cuts. */
  sectionPiece: number
}

/**
 * Takes the stretch between two cuts out of a line. A cut on an end leaves two pieces instead of three.
 * On a loop the rest is one piece: it starts at the second cut and runs through the loop's start to the first.
 */
export function cutSection(coords: readonly LngLat[], waypoints: readonly LngLat[] | null, cuts: readonly Cut[], loop: boolean): Section {
  const pieces = cutAt(coords, cuts)
  const split = waypoints ? partitionWaypoints(coords, waypoints, cuts) : null
  if (loop && pieces.length === 3) {
    return {
      pieces: [joinPieces(pieces[2]!, pieces[0]!), pieces[1]!],
      waypoints: split && [joinPieces(split[2]!, split[0]!), split[1]!],
      sectionPiece: 1
    }
  }
  const startsOnEnd = cuts.length > 0 && Math.min(...cuts.map(posOf)) <= EPS_T
  return { pieces, waypoints: split, sectionPiece: pieces.length > 1 && !startsOnEnd ? 1 : 0 }
}

/** The cut at route waypoint `k`, placed exactly as `partitionWaypoints` places it. */
export function waypointCut(coords: readonly LngLat[], waypoints: readonly LngLat[], k: number): Cut | null {
  let prev = 0
  let loc: Located | null = null
  for (const w of waypoints.slice(0, k + 1)) {
    loc = locate(coords, w, undefined, prev)
    if (loc) prev = posOf(loc)
  }
  return loc && { segIndex: loc.segIndex, t: loc.t }
}

/** Whether the ends nearly meet. */
export function isLoop(coords: readonly LngLat[], ft = 50): boolean {
  if (coords.length < 3) return false
  return distFt(coords[0]!, coords.at(-1)!) <= (ft > 0 ? ft : 50)
}
