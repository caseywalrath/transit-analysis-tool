// Network connectors: where drawn connector lines cross or meet the street network, as a planar split.
// Coordinates are [lng, lat]. The caller supplies the candidate streets near the connectors and applies the result.
// Port of js/core/connector-graph.js; test/connectorGraph.test.ts checks it against the recorded values.

import type { LngLat } from './paths.ts'
export type Edge = [LngLat, LngLat]
/** A street's id as the caller knows it: an index in the app, a name in tests. */
export type SegId = string | number

export interface Connector {
  id: string
  coords: LngLat[]
}

export interface Candidate {
  segId: SegId
  coords: Edge
  pedBlocked?: boolean
  userExcluded?: boolean
}

export interface PlanarizeOptions {
  snapToleranceKm?: number
  weldVertices?: boolean
  splitCrossings?: boolean
}

export interface Intersection {
  point: LngLat
  /** Position along the first segment, 0 to 1. */
  tAB: number
  /** Position along the second segment, 0 to 1. */
  tCD: number
}

export interface NearestPoint {
  distKm: number
  point: LngLat
  /** Position along the segment, 0 to 1. */
  t: number
}

export interface SplitPoint {
  t: number
  point: LngLat
}

export interface ChainSplit extends SplitPoint {
  segIndex: number
}

export interface AddedEdge {
  coords: Edge
  kind: 'connector' | 'split'
  srcId: SegId
}

export interface Join {
  point: LngLat
  kind: 'crossing' | 'weld'
  connectorId: string
  segId: SegId
}

export interface Orphan {
  connectorId: string
  point: LngLat
  /** Distance to the nearest street, or null when welding was not tried. Infinity when no candidate exists. */
  nearestKm: number | null
}

export interface PlanarizeResult {
  addEdges: AddedEdge[]
  removeSegIds: string[]
  joins: Join[]
  orphans: Orphan[]
}

// Same equirectangular constants as the street graph's nearest-point distance, so both agree on distances.
const KM_PER_DEG_LAT = 110.574
const kmPerDegLng = (lat: number): number => 111.32 * Math.cos((lat * Math.PI) / 180)

// Matches the street graph's 6-decimal node key (about 0.1 m): points this close are one node, so no
// zero-length edge or redundant split is ever emitted.
const COORD_EPS_DEG = 1e-6
const PARALLEL_EPS = 1e-9
const RANGE_EPS = 1e-9

const coordsEqual = (a: LngLat, b: LngLat): boolean =>
  Math.abs(a[0] - b[0]) < COORD_EPS_DEG && Math.abs(a[1] - b[1]) < COORD_EPS_DEG

// Every consecutive pair of vertices, zero-length ones included.
function segmentPairs(points: readonly LngLat[]): Edge[] {
  const pairs: Edge[] = []
  for (let j = 1; j < points.length; j++) {
    const a = points[j - 1]
    const b = points[j]
    if (a && b) pairs.push([a, b])
  }
  return pairs
}

/** Intersection of two segments in local km around the first one's start, or null for parallel or out-of-range pairs. */
export function segmentIntersection(a: LngLat, b: LngLat, c: LngLat, d: LngLat): Intersection | null {
  const [originLng, originLat] = a
  const kLng = kmPerDegLng(originLat)
  const kLat = KM_PER_DEG_LAT
  const toXY = (p: LngLat): LngLat => [(p[0] - originLng) * kLng, (p[1] - originLat) * kLat]
  const A = toXY(a)
  const B = toXY(b)
  const C = toXY(c)
  const D = toXY(d)
  const rX = B[0] - A[0]
  const rY = B[1] - A[1]
  const sX = D[0] - C[0]
  const sY = D[1] - C[1]
  const denom = rX * sY - rY * sX
  if (Math.abs(denom) < PARALLEL_EPS) return null // parallel or collinear: never split

  const qpX = C[0] - A[0]
  const qpY = C[1] - A[1]
  let t = (qpX * sY - qpY * sX) / denom
  let u = (qpX * rY - qpY * rX) / denom
  // A small tolerance keeps a hit that lands almost exactly on an endpoint.
  if (t < -RANGE_EPS || t > 1 + RANGE_EPS || u < -RANGE_EPS || u > 1 + RANGE_EPS) return null
  t = Math.min(1, Math.max(0, t))
  u = Math.min(1, Math.max(0, u))

  const px = A[0] + t * rX
  const py = A[1] + t * rY
  return { point: [originLng + px / kLng, originLat + py / kLat], tAB: t, tCD: u }
}

/** The nearest point on segment a-b to p, with its distance in km. */
export function pointToSegmentKm(p: LngLat, a: LngLat, b: LngLat): NearestPoint {
  const kLat = KM_PER_DEG_LAT
  const kLng = kmPerDegLng(p[1])
  const ax = (a[0] - p[0]) * kLng
  const ay = (a[1] - p[1]) * kLat
  const bx = (b[0] - p[0]) * kLng
  const by = (b[1] - p[1]) * kLat
  const dx = bx - ax
  const dy = by - ay
  let t = 0
  if (dx !== 0 || dy !== 0) {
    t = -(ax * dx + ay * dy) / (dx * dx + dy * dy)
    t = Math.min(1, Math.max(0, t))
  }
  const nx = ax + t * dx
  const ny = ay + t * dy
  return { distKm: Math.sqrt(nx * nx + ny * ny), point: [p[0] + nx / kLng, p[1] + ny / kLat], t }
}

/** Cuts a polyline at the given splits and returns its non-zero-length edges in order. */
export function splitChain(coords: readonly LngLat[] | null, splits: readonly ChainSplit[] | null): Edge[] {
  if (!coords || coords.length < 2) return []
  const bySeg = new Map<number, SplitPoint[]>()
  for (const s of splits ?? []) {
    const list = bySeg.get(s.segIndex) ?? []
    list.push(s)
    bySeg.set(s.segIndex, list)
  }
  const verts: LngLat[] = coords.slice(0, 1)
  for (const [i, next] of coords.slice(1).entries()) {
    const segSplits = [...(bySeg.get(i) ?? [])].sort((x, y) => x.t - y.t)
    for (const s of segSplits) verts.push(s.point)
    verts.push(next)
  }
  return segmentPairs(verts).filter(([a, b]) => !coordsEqual(a, b))
}

// A candidate street or a piece of one. Base streets keep their id; pieces of connectors carry the connector's id.
type Source = { kind: 'base'; segId: SegId } | { kind: 'connector'; connectorId: string }

interface PoolEntry {
  id: SegId
  coords: Edge
  pedBlocked: boolean
  userExcluded: boolean
  source: Source
}

const sourceId = (source: Source): SegId => (source.kind === 'base' ? source.segId : source.connectorId)

/**
 * Splits connectors where they cross streets (when splitCrossings is on) and welds their endpoints to the
 * nearest street within snapToleranceKm. Connectors are processed in order, so a later connector can cross or
 * weld to an earlier one. Motorways and trunks (pedBlocked) are never joined; user-excluded streets still are.
 */
export function planarizeConnectors(
  connectors: readonly Connector[] | null,
  candidates: readonly Candidate[] | null,
  opts: PlanarizeOptions = {},
): PlanarizeResult {
  const snapToleranceKm = opts.snapToleranceKm ?? 0
  const weldVertices = opts.weldVertices !== false
  const splitCrossings = opts.splitCrossings ?? false
  const list = connectors ?? []

  const addEdges: AddedEdge[] = []
  // Plain objects, not Maps: Object.keys puts integer-like keys first, ascending, and that order decides
  // the order of added edges and removed ids, which the caller relies on.
  const removeSegIdsSet: Record<string, true> = {}
  const joins: Join[] = []
  const orphans: Orphan[] = []

  // Live candidate pool: base streets, plus the (already split) pieces of connectors processed so far.
  const pool: PoolEntry[] = (candidates ?? []).map((c) => ({
    id: c.segId,
    coords: c.coords,
    pedBlocked: c.pedBlocked ?? false,
    userExcluded: c.userExcluded ?? false,
    source: { kind: 'base', segId: c.segId },
  }))
  let synthCounter = 0

  // Replaces an entry in the pool with its pieces cut at splitPts. An addEdges record the entry was already
  // emitted under is dropped first, so splitting an already-split piece twice leaves no stale edge.
  function applySplit(entry: PoolEntry, splitPts: SplitPoint[]): void {
    const idx = pool.indexOf(entry)
    if (idx < 0 || !splitPts.length) return
    const edges = splitChain(
      entry.coords,
      splitPts.map((s) => ({ segIndex: 0, t: s.t, point: s.point })),
    )
    pool.splice(idx, 1)
    const kind = entry.source.kind === 'base' ? 'split' : 'connector'
    const srcId = sourceId(entry.source)
    const staleIdx = addEdges.findLastIndex(
      (ae) => ae.kind === kind && ae.srcId === srcId && coordsEqual(ae.coords[0], entry.coords[0]) && coordsEqual(ae.coords[1], entry.coords[1]),
    )
    if (staleIdx >= 0) addEdges.splice(staleIdx, 1)
    if (entry.source.kind === 'base') removeSegIdsSet[String(entry.source.segId)] = true
    for (const e of edges) {
      addEdges.push({ coords: e, kind, srcId })
      pool.push({ id: `${srcId}#${synthCounter++}`, coords: e, pedBlocked: false, userExcluded: false, source: entry.source })
    }
  }

  // Pass A: crossing splits. Each connector's finished edges join the pool for the connectors after it.
  for (const connector of list) {
    const coords = connector.coords
    if (coords.length < 2) continue

    let ownEdges: Edge[]
    if (splitCrossings) {
      const ownSplits: ChainSplit[] = []
      for (const [segIndex, [cA, cB]] of segmentPairs(coords).entries()) {
        const snapshot = pool.slice() // frozen for this connector segment's scan
        const poolHits: Record<string, { entry: PoolEntry; pts: SplitPoint[] }> = {}
        for (const seg of snapshot) {
          // Motorways and trunks never join. A user-excluded street is not class-blocked, so it stays joinable.
          if (seg.pedBlocked && !seg.userExcluded) continue
          if (seg.source.kind === 'connector' && seg.source.connectorId === connector.id) continue // no self-crossing
          const hit = segmentIntersection(cA, cB, seg.coords[0], seg.coords[1])
          if (!hit) continue
          ownSplits.push({ segIndex, t: hit.tAB, point: hit.point })
          const hits = (poolHits[String(seg.id)] ??= { entry: seg, pts: [] })
          hits.pts.push({ t: hit.tCD, point: hit.point })
          joins.push({ point: hit.point, kind: 'crossing', connectorId: connector.id, segId: sourceId(seg.source) })
        }
        for (const { entry, pts } of Object.values(poolHits)) applySplit(entry, pts)
      }
      ownEdges = splitChain(coords, ownSplits)
    } else {
      ownEdges = segmentPairs(coords).filter(([a, b]) => !coordsEqual(a, b))
    }

    for (const e of ownEdges) {
      addEdges.push({ coords: e, kind: 'connector', srcId: connector.id })
      pool.push({
        id: `${connector.id}#${synthCounter++}`,
        coords: e,
        pedBlocked: false,
        userExcluded: false,
        source: { kind: 'connector', connectorId: connector.id },
      })
    }
  }

  // Pass B: welding, against the final pool. Weld order between connectors does not matter; crossing order (pass A) does.
  for (const connector of list) {
    const coords = connector.coords
    if (coords.length < 2) continue

    for (const [vi, v] of coords.entries()) {
      const isEndpoint = vi === 0 || vi === coords.length - 1

      if (!weldVertices || !(snapToleranceKm > 0)) {
        if (isEndpoint && !joins.some((j) => j.connectorId === connector.id && coordsEqual(j.point, v))) {
          orphans.push({ connectorId: connector.id, point: v, nearestKm: null })
        }
        continue
      }

      let best: (NearestPoint & { entry: PoolEntry }) | null = null
      for (const seg of pool) {
        // Same carve-out as pass A: motorways and trunks never weld; user-excluded streets do.
        if (seg.pedBlocked && !seg.userExcluded) continue
        if (seg.source.kind === 'connector' && seg.source.connectorId === connector.id) continue // not to its own chain
        const np = pointToSegmentKm(v, seg.coords[0], seg.coords[1])
        if (!best || np.distKm < best.distKm) best = { distKm: np.distKm, point: np.point, t: np.t, entry: seg }
      }

      if (!best || best.distKm > snapToleranceKm) {
        if (isEndpoint) orphans.push({ connectorId: connector.id, point: v, nearestKm: best ? best.distKm : Infinity })
        continue
      }

      const weldPoint = best.point
      const segId = sourceId(best.entry.source)
      const atExistingVertex = coordsEqual(weldPoint, best.entry.coords[0]) || coordsEqual(weldPoint, best.entry.coords[1])
      if (!atExistingVertex) applySplit(best.entry, [{ t: best.t, point: weldPoint }])
      // A connector end already on the weld point needs no link edge: the shared node joins them downstream.
      if (!coordsEqual(v, weldPoint)) addEdges.push({ coords: [v, weldPoint], kind: 'connector', srcId: connector.id })
      joins.push({ point: weldPoint, kind: 'weld', connectorId: connector.id, segId })
    }
  }

  return {
    addEdges,
    removeSegIds: Object.keys(removeSegIdsSet),
    joins,
    orphans,
  }
}
