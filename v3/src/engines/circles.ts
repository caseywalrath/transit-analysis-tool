// Joins many circles into areas. Following only the parts of each outline that no other circle covers is far quicker than
// joining them as polygons, which takes minutes for the stops of a whole city.
import { circle, ringSqMi } from './areas.ts'
import { pointInRing } from './boxHits.ts'
import { joinAreas } from './clip.ts'
import { signedArea } from './files/fields.ts'
import { boundsOf, MI_PER_DEG, type LngLat } from './paths.ts'

export interface Circle { at: LngLat; miles: number }

const TURN = 2 * Math.PI
const turned = (angle: number) => ((angle % TURN) + TURN) % TURN
/** Slivers left by rounding where three outlines meet, in square miles. */
const NOTHING = 1e-7

/** On one plane where circles on the ground are circles too (Mercator, in radians), so that every two agree on where they meet. */
interface Disk { x: number; y: number; r: number }
const RAD = Math.PI / 180
const EARTH_MI = MI_PER_DEG / RAD
const toPlane = ({ at: [lng, lat], miles }: Circle): Disk => ({ x: lng * RAD, y: Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)), r: miles / EARTH_MI / Math.cos(lat * RAD) })
const fromPlane = (x: number, y: number): LngLat => [x / RAD, (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / RAD]

/** A stretch of a circle that no other covers, from where it leaves circle `after` to where it meets circle `before`. */
interface Arc { of: number; start: number; end: number; after: number; before: number }

/** Everywhere within any of the circles. Each area is its outer ring, then any holes. */
export const joinCircles = (circles: readonly Circle[]): LngLat[][][] => followCircles(circles) ?? joinAreas(circles.map(({ at, miles }) => [circle(at, miles)]))

/** The same by following outlines, or null when one cannot be followed around. */
export function followCircles(circles: readonly Circle[]): LngLat[][][] | null {
  const disks = apart(circles.filter(({ miles }) => miles > 0).map(toPlane))
  // Three outlines through one point break the trail around an area. Radiuses that differ by less than an inch do not meet there.
  for (const nudge of [0, 3e-6, 7e-6]) {
    const rings = outlines(nudge ? disks.map((disk, i) => ({ ...disk, r: disk.r * (1 + nudge * (((i * 7919) % 101) / 101 - 0.5)) })) : disks)
    if (rings) return withHoles(rings)
  }
  return null
}

/** The edges of what the circles cover, or null when one cannot be followed around. */
function outlines(disks: readonly Disk[]): LngLat[][] | null {
  const near = neighbors(disks)
  const arcs = disks.map((_, i) => openArcs(disks, i, near[i]!))
  const rings: LngLat[][] = []
  const used = new Set<Arc>()
  for (const [i, own] of arcs.entries()) {
    if (own === 'whole') {
      const ring = along(disks[i]!, { start: 0, end: TURN - 1e-9 })
      rings.push([...ring, ring[0]!])
      continue
    }
    for (const first of own) {
      if (used.has(first)) continue
      const ring: LngLat[] = []
      let arc: Arc | undefined = first
      while (arc && !used.has(arc)) {
        used.add(arc)
        ring.push(...along(disks[arc.of]!, arc))
        const from: Arc = arc
        const next = arcs[from.before]!
        arc = next === 'whole' ? undefined : next.filter(({ after }) => after === from.of).sort((a, b) => gap(disks, from, a) - gap(disks, from, b))[0]
      }
      if (arc !== first) return null
      rings.push([...ring, ring[0]!])
    }
  }
  return rings
}

function withHoles(rings: readonly LngLat[][]): LngLat[][][] {
  const outers = rings.filter((ring) => signedArea(ring) > 0 && ringSqMi(ring) > NOTHING).map((ring) => ({ rings: [ring], size: ringSqMi(ring), box: boundsOf(ring)! })).sort((a, b) => a.size - b.size)
  for (const hole of rings) {
    if (signedArea(hole) > 0 || ringSqMi(hole) <= NOTHING) continue
    const [x, y] = hole[0]!
    // The smallest around it, when one area lies in a hole of another.
    outers.find(({ rings: [outer], box: [[west, south], [east, north]] }) => x >= west && x <= east && y >= south && y <= north && pointInRing(middleOf(hole), outer!))?.rings.push(hole)
  }
  return outers.map(({ rings: own }) => own)
}
/** A place on the hole's edge between two of its points, clear of the outline around it where the two touch at a corner. */
const middleOf = ([a, b]: readonly LngLat[]): LngLat => [(a![0] + b![0]) / 2, (a![1] + b![1]) / 2]

/** Without those that lie inside another, or are the same as another. */
function apart(disks: readonly Disk[]): Disk[] {
  const seen = new Map<string, Disk>()
  for (const one of disks) {
    const key = `${one.x.toFixed(8)} ${one.y.toFixed(8)}`
    if (!((seen.get(key)?.r ?? 0) >= one.r)) seen.set(key, one)
  }
  const all = [...seen.values()]
  const near = neighbors(all)
  return all.filter((one, i) => !near[i]!.some((j) => between(one, all[j]!) + one.r <= all[j]!.r))
}
const between = (a: Disk, b: Disk) => Math.hypot(b.x - a.x, b.y - a.y)

/** The circles that overlap each. */
function neighbors(disks: readonly Disk[]): number[][] {
  const size = 2 * disks.reduce((most, { r }) => Math.max(most, r), 0) || 1
  const cells = new Map<string, number[]>()
  disks.forEach(({ x, y }, i) => {
    const key = `${Math.floor(x / size)},${Math.floor(y / size)}`
    const cell = cells.get(key)
    if (cell) cell.push(i)
    else cells.set(key, [i])
  })
  return disks.map((one, i) => {
    const [column, row] = [Math.floor(one.x / size), Math.floor(one.y / size)]
    const found: number[] = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of cells.get(`${column + dx},${row + dy}`) ?? []) if (j !== i && between(one, disks[j]!) < one.r + disks[j]!.r) found.push(j)
    }
    return found
  })
}

function openArcs(disks: readonly Disk[], i: number, near: readonly number[]): Arc[] | 'whole' {
  const one = disks[i]!
  const covered: { start: number; end: number; by: number }[] = []
  for (const j of near) {
    const other = disks[j]!
    const away = between(one, other)
    // Where one holds the other, all of the larger one's outline is clear.
    if (away + other.r <= one.r) continue
    const half = Math.acos(Math.max(-1, Math.min(1, (away * away + one.r * one.r - other.r * other.r) / (2 * away * one.r))))
    const start = turned(Math.atan2(other.y - one.y, other.x - one.x) - half)
    covered.push({ start, end: start + 2 * half, by: j })
  }
  if (!covered.length) return 'whole'
  covered.sort((a, b) => a.start - b.start)
  const arcs: Arc[] = []
  // A cover can pass the start of the circle, so the one that reaches farthest is known only after going around once.
  let last = covered.reduce((far, cover) => (cover.end > far.end ? cover : far))
  for (const { start, end, by } of covered) {
    const cover = { start: start + TURN, end: end + TURN, by }
    if (cover.start > last.end) arcs.push({ of: i, start: last.end, end: cover.start, after: last.by, before: by })
    if (cover.end > last.end) last = cover
  }
  return arcs
}

const placeOn = ({ x, y, r }: Disk, angle: number): [number, number] => [x + Math.cos(angle) * r, y + Math.sin(angle) * r]
/** How far apart one arc ends and another starts. They share the place where their circles meet. */
function gap(disks: readonly Disk[], from: Arc, to: Arc): number {
  const [endX, endY] = placeOn(disks[from.of]!, from.end)
  const [x, y] = placeOn(disks[to.of]!, to.start)
  return Math.hypot(x - endX, y - endY)
}
/** The points of an arc, with those a whole circle would have in between. The next arc starts where this one ends. */
function along(disk: Disk, { start, end }: Pick<Arc, 'start' | 'end'>): LngLat[] {
  const step = TURN / 64
  const points = [fromPlane(...placeOn(disk, start))]
  for (let k = Math.floor(start / step) + 1; k * step < end; k++) points.push(fromPlane(...placeOn(disk, k * step)))
  return points
}
