// Grid arithmetic for a fixed longitude/latitude grid of square cells: which squares a box touches,
// each square's rectangle and key, and the squares still to fetch.
// Port of js/core/prefetch-grid.js; test/prefetchGrid.test.ts checks it against the recorded values.
// squaresForBox, squaresForBoxes, squareRect, orderByDistance and coverRect throw only for a bad square size;
// a box, point or list that is not usable returns an empty list or null.

/** West, south, east, north in degrees. */
export type Box = [west: number, south: number, east: number, north: number]
/** West, south, east, north of one square. */
export type Rect = Box

export interface Square {
  col: number
  row: number
  key: string
}

// Grid units per degree. Whole grid units keep a box edge that sits on a grid line exactly on it;
// floating-point division would leave it a hair to one side and add a square that was not asked for.
const SCALE = 1e7

// Approximate kilometres per degree of latitude, and of longitude at the equator (WGS84 arc lengths).
const KM_PER_DEG_LAT = 110.574
const KM_PER_DEG_LON_EQUATOR = 111.32

// Below this cosine of latitude the longitude span is undefined near a pole, so the whole range is used.
const POLE_COS = 1e-6

const isFiniteNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi)

// A size that rounds to less than one grid unit would divide by zero, so it is refused with the same
// message as a non-positive size.
function gridSize(sizeDeg: number): number {
  if (!Number.isFinite(sizeDeg) || sizeDeg <= 0) throw new Error('Invalid square size')
  const s = Math.round(sizeDeg * SCALE)
  if (s < 1) throw new Error('Invalid square size')
  return s
}

// Zero-width and zero-height boxes are valid: a point query is a box with equal edges.
function isBox(box: unknown): box is Box {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(isFiniteNumber)) return false
  const [w, s, e, n] = box as Box
  return w <= e && s <= n && w >= -180 && e <= 180 && s >= -90 && n <= 90
}

// Last cell index touched by the interval [lo, hi] in grid units. An upper edge on a grid line does not
// claim the cell beyond it, so a box that fills one cell gets one square. A zero-width interval still
// gets the cell it lies in.
function lastIndex(lo: number, hi: number, s: number): number {
  if (hi > lo && hi % s === 0) return hi / s - 1
  return Math.floor(hi / s)
}

/** The map key of one square, e.g. "1874_3249". */
export function squareKey(col: number, row: number): string {
  return `${col}_${row}`
}

/** The squares a box touches, in row-major order (rows ascending, then columns). */
export function squaresForBox(box: unknown, sizeDeg: number): Square[] {
  const s = gridSize(sizeDeg)
  if (!isBox(box)) return []
  const [west, south, east, north] = box
  const x0 = Math.round((west + 180) * SCALE)
  const y0 = Math.round((south + 90) * SCALE)
  const x1 = Math.round((east + 180) * SCALE)
  const y1 = Math.round((north + 90) * SCALE)
  const colMin = Math.floor(x0 / s)
  const colMax = lastIndex(x0, x1, s)
  const rowMin = Math.floor(y0 / s)
  const rowMax = lastIndex(y0, y1, s)
  const out: Square[] = []
  for (let row = rowMin; row <= rowMax; row++) {
    for (let col = colMin; col <= colMax; col++) out.push({ col, row, key: squareKey(col, row) })
  }
  return out
}

/** The union of the squares of several boxes, each square once, in row-major order. */
export function squaresForBoxes(boxes: readonly unknown[] | null, sizeDeg: number): Square[] {
  gridSize(sizeDeg)
  if (!Array.isArray(boxes)) return []
  const seen = new Set<string>()
  const out: Square[] = []
  for (const box of boxes) {
    for (const square of squaresForBox(box, sizeDeg)) {
      if (seen.has(square.key)) continue
      seen.add(square.key)
      out.push(square)
    }
  }
  return out.sort((a, b) => a.row - b.row || a.col - b.col)
}

/** The rectangle of one square. Edges come from whole grid units, so a rect maps back to the same square. */
export function squareRect(col: number, row: number, sizeDeg: number): Rect {
  const s = gridSize(sizeDeg)
  return [(col * s) / SCALE - 180, (row * s) / SCALE - 90, ((col + 1) * s) / SCALE - 180, ((row + 1) * s) / SCALE - 90]
}

/**
 * A box of km around a point, for limiting which squares a search can reach. The longitude span is widened
 * by 1/cos(lat); near a pole, or where that span exceeds 180 degrees, the whole longitude range is used.
 */
export function reachBox(lon: number, lat: number, km: number): Box | null {
  if (!isFiniteNumber(lon) || !isFiniteNumber(lat) || !isFiniteNumber(km) || km < 0) return null
  const dLat = km / KM_PER_DEG_LAT
  const cosLat = Math.cos((lat * Math.PI) / 180)
  const dLon = km / (KM_PER_DEG_LON_EQUATOR * cosLat)
  let w = -180
  let e = 180
  if (cosLat >= POLE_COS && dLon <= 180) {
    w = lon - dLon
    e = lon + dLon
  }
  return [clamp(w, -180, 180), clamp(lat - dLat, -90, 90), clamp(e, -180, 180), clamp(lat + dLat, -90, 90)]
}

/**
 * Orders squares by distance from a point, nearest first. Longitude is scaled by cos(lat) so the ranking
 * matches real distance; ties fall to key order. The input is not changed.
 */
export function orderByDistance(squares: readonly Square[] | null, lon: number, lat: number, sizeDeg: number): Square[] {
  gridSize(sizeDeg)
  if (!Array.isArray(squares)) return []
  const cosLat = Math.cos((lat * Math.PI) / 180)
  const items = squares.map((sq) => {
    const [w, s, e, n] = squareRect(sq.col, sq.row, sizeDeg)
    const dx = ((w + e) / 2 - lon) * cosLat
    const dy = (s + n) / 2 - lat
    return { sq, d2: dx * dx + dy * dy }
  })
  items.sort((a, b) => {
    if (a.d2 !== b.d2) return a.d2 < b.d2 ? -1 : 1
    if (a.sq.key !== b.sq.key) return a.sq.key < b.sq.key ? -1 : 1
    return 0
  })
  return items.map((it) => it.sq)
}

// Only a set entry that is exactly true counts as marked.
const isMarked = (set: Record<string, boolean> | null, key: string): boolean => set?.[key] === true

/** The squares that are neither ready nor bad, in input order, at most `max` of them. A non-positive-integer `max` means no limit. */
export function squaresToFetch(
  squares: readonly Square[] | null,
  readySet: Record<string, boolean> | null,
  badSet: Record<string, boolean> | null,
  max?: number,
): Square[] {
  if (!Array.isArray(squares)) return []
  const n = max ?? 0
  const limit = Number.isInteger(n) && n > 0 ? n : Infinity
  return squares.filter((sq) => !isMarked(readySet, sq.key) && !isMarked(badSet, sq.key)).slice(0, limit)
}

/**
 * The one rectangle that covers every square a box touches, so a coverage test can ask whether a box lies
 * inside one loaded rectangle even when it spans several squares. Null for an invalid box.
 */
export function coverRect(box: unknown, sizeDeg: number): Rect | null {
  const squares = squaresForBox(box, sizeDeg)
  const first = squares[0]
  const last = squares.at(-1)
  if (!first || !last) return null
  const a = squareRect(first.col, first.row, sizeDeg)
  const b = squareRect(last.col, last.row, sizeDeg)
  // Rounded to the grid's own precision: floating point leaves edges like 40.599999999999994, and a box
  // edge exactly on that grid line must still count as inside.
  const r = (v: number): number => Math.round(v * SCALE) / SCALE
  return [r(a[0]), r(a[1]), r(b[2]), r(b[3])]
}
