// What a selection box touches. Everything is in screen pixels, and box edges count as inside.
export type XY = [number, number]
export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}
/** `touch`: any part of the shape meets the box. `within`: the whole shape is inside it. */
export type BoxMode = 'touch' | 'within'

export const normRect = (x0: number, y0: number, x1: number, y1: number): Rect => ({
  minX: Math.min(x0, x1),
  minY: Math.min(y0, y1),
  maxX: Math.max(x0, x1),
  maxY: Math.max(y0, y1)
})

export const pointInRect = ([x, y]: XY, r: Rect): boolean => x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY

/** Liang-Barsky clip. */
export function segmentIntersectsRect(a: XY, b: XY, r: Rect): boolean {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  if (dx === 0 && dy === 0) return pointInRect(a, r)
  let t0 = 0
  let t1 = 1
  const edges: [number, number][] = [
    [-dx, a[0] - r.minX],
    [dx, r.maxX - a[0]],
    [-dy, a[1] - r.minY],
    [dy, r.maxY - a[1]]
  ]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false // parallel to this edge and outside it
      continue
    }
    const t = q / p
    if (p < 0) {
      if (t > t1) return false
      if (t > t0) t0 = t
    } else {
      if (t < t0) return false
      if (t < t1) t1 = t
    }
  }
  return t0 <= t1
}

/** Even-odd ray casting. The ring may or may not repeat its first vertex. */
export function pointInRing([x, y]: XY, ring: readonly XY[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!
    const [xj, yj] = ring[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** The same for many places and a long ring: each looks only at the edges beside it. */
export function ringTest(ring: readonly XY[]): (at: XY) => boolean {
  if (ring.length < SHORT) return (at) => pointInRing(at, ring)
  const [south, north] = ring.reduce(([low, high], [, y]) => [Math.min(low, y), Math.max(high, y)], [Infinity, -Infinity])
  const bands: number[][] = Array.from({ length: ring.length >> 2 }, () => [])
  const bandOf = (y: number) => Math.min(bands.length - 1, Math.floor(((y - south) / (north - south || 1)) * bands.length))
  ring.forEach(([, y], i) => {
    const ends = [bandOf(y), bandOf(ring.at(i - 1)![1])]
    for (let band = Math.min(...ends); band <= Math.max(...ends); band++) bands[band]!.push(i)
  })
  return ([x, y]) => {
    if (!(y >= south && y <= north)) return false
    let inside = false
    for (const i of bands[bandOf(y)]!) {
      const [xi, yi] = ring[i]!
      const [xj, yj] = ring.at(i - 1)!
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }
}
const SHORT = 32

export function bboxOf(points: readonly XY[]): Rect | null {
  if (!points.length) return null
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const [x, y] of points) {
    if (x < box.minX) box.minX = x
    if (x > box.maxX) box.maxX = x
    if (y < box.minY) box.minY = y
    if (y > box.maxY) box.maxY = y
  }
  return box
}

/** Quick pre-filter: whether a shape with this bounding box could touch the selection. */
export const bboxIntersectsRect = (bbox: Rect | null, r: Rect): boolean =>
  !!bbox && bbox.minX <= r.maxX && bbox.maxX >= r.minX && bbox.minY <= r.maxY && bbox.maxY >= r.minY

export function lineHits(points: readonly XY[], r: Rect, mode: BoxMode): boolean {
  if (!points.length) return false
  if (mode === 'within') return points.every((p) => pointInRect(p, r))
  return points.some((p) => pointInRect(p, r)) || points.some((p, i) => i > 0 && segmentIntersectsRect(points[i - 1]!, p, r))
}

/** `rings[0]` is the outline, the rest are holes. */
export function polygonHits(rings: readonly XY[][], r: Rect, mode: BoxMode): boolean {
  const outer = rings[0]
  if (!outer?.length) return false
  if (mode === 'within') return outer.every((p) => pointInRect(p, r))
  // The modulo closes a ring that does not repeat its first vertex.
  if (rings.some((ring) => ring.some((p, i) => pointInRect(p, r) || segmentIntersectsRect(p, ring[(i + 1) % ring.length]!, r)))) return true
  // No edge touches, so the box is wholly inside the polygon, wholly outside it, or inside a hole.
  const center: XY = [(r.minX + r.maxX) / 2, (r.minY + r.maxY) / 2]
  return pointInRing(center, outer) && !rings.slice(1).some((hole) => pointInRing(center, hole))
}

/** Applies what a drag hit to the current selection. Keeps order and drops duplicates. */
export function combineKeys(current: readonly string[], hits: readonly string[], op: 'replace' | 'add' | 'remove'): string[] {
  if (op === 'replace') return [...new Set(hits)]
  if (op === 'add') return [...new Set([...current, ...hits])]
  const drop = new Set(hits)
  return [...new Set(current)].filter((key) => !drop.has(key))
}

type Shape = { type: string; coordinates?: unknown; geometries?: readonly Shape[] }
/** Whether a unit of a map is in a box: a point inside it, a line that touches it, an area whose middle is inside. */
export function geometryHits(geometry: Shape, project: (at: XY) => XY, r: Rect): boolean {
  const { type, coordinates } = geometry
  switch (type) {
    case 'Point': return pointInRect(project(coordinates as XY), r)
    case 'MultiPoint': return (coordinates as XY[]).some((at) => pointInRect(project(at), r))
    case 'LineString': return lineHits((coordinates as XY[]).map(project), r, 'touch')
    case 'MultiLineString': return (coordinates as XY[][]).some((path) => lineHits(path.map(project), r, 'touch'))
    case 'Polygon': case 'MultiPolygon': {
      const outer = type === 'Polygon' ? (coordinates as XY[][])[0]! : (coordinates as XY[][][]).flatMap(([ring = []]) => ring)
      const box = bboxOf(outer)
      return !!box && pointInRect(project([(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2]), r)
    }
    case 'GeometryCollection': return (geometry.geometries ?? []).some((one) => geometryHits(one, project, r))
    default: return false
  }
}
