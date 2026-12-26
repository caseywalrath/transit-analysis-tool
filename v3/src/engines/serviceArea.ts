// The ADA complementary paratransit service area: the corridors that 49 CFR 37.131(a) draws around fixed routes, when each is in
// service, and the gaps between them.
import { areaSqMi, ringSqMi } from './areas.ts'
import { pointInRing } from './boxHits.ts'
import { joinCircles } from './circles.ts'
import { fine, inBox, joinAreas, sharedBy, without } from './clip.ts'
import { aroundArea, aroundPath } from './near.ts'
import { boundsOf, simplify, type LngLat } from './paths.ts'
import type { DayType } from './schedule.ts'
import { inServiceBy, type RunsByDay, type Stretch } from './serviceHours.ts'

type Parts = LngLat[][][]
/** What is around the trips that run the same way. `runs` is null without a schedule, which counts as always in service. */
export interface Corridor { route: string; parts: Parts; runs: RunsByDay | null }

/** Feet that a path may be off, about the width of a street and far less than that of a corridor. */
const PATH_FT = 25
/** The same for the edge of a corridor. */
const EDGE_FT = 10
/** Along a bus route, its whole path with a round end. Along rail, a circle at each station. */
export function corridorOf(kind: 'bus' | 'rail', path: readonly LngLat[], stations: readonly LngLat[], miles: number): Parts {
  if (kind === 'rail') return fine(joinCircles(stations.map((at) => ({ at, miles }))))
  const own = path.filter((at, i) => !i || String(at) !== String(path[i - 1]))
  // A round end of 64 sides is within 5 ft of round.
  return fine(own.length > 1 ? thinned(aroundPath(simplify(own, PATH_FT), miles, 16)) : joinCircles(own.map((at) => ({ at, miles }))))
}
/** Without the points that its shape does not need. A ring is thinned by halves, since it ends where it starts. */
export const thinned = (parts: Parts, feet = EDGE_FT): Parts => parts.map((rings) => rings.map((ring) => {
  const half = ring.length >> 1
  return [...simplify(ring.slice(0, half + 1), feet), ...simplify(ring.slice(half), feet).slice(1)]
}))

/** What is in a hole besides the corridors that lie in it on their own. Those can have holes too, which are other gaps. */
const gapIn = (parts: Parts, hole: LngLat[]): Parts => without([[hole]], parts.flatMap(([outer]) => (isIn(outer!, hole) ? [[outer!]] : [])))
/** Whether an area lies in a hole of another one. */
const isIn = (outer: LngLat[], hole: LngLat[]) => !outer.includes(hole[0]!) && pointInRing(outer[0]!, hole)

/** Fills what is surrounded and no larger than this. What was filled is given too. */
export function fillGaps(parts: Parts, upToSqMi: number): { parts: Parts; gaps: Parts } {
  const gaps: Parts = []
  /** Every hole, and whether it is filled. */
  const holes = parts.flatMap((rings) => rings.slice(1).map((hole) => {
    const gap = gapIn(parts, hole)
    const isFilled = areaSqMi(gap) <= upToSqMi
    if (isFilled) gaps.push(...gap)
    return { hole, rings, isFilled }
  }))
  if (!gaps.length) return { parts, gaps }
  /** The area that one is a part of afterward: its own, or the one around the filled hole that it lies in. */
  const wholeOf = (rings: LngLat[][]): LngLat[][] => {
    const [around] = holes.filter(({ hole, rings: own }) => own !== rings && isIn(rings[0]!, hole)).sort((a, b) => ringSqMi(a.hole) - ringSqMi(b.hole))
    return around?.isFilled ? wholeOf(around.rings) : rings
  }
  const open = new Map<LngLat[][], LngLat[][]>()
  for (const rings of parts) if (wholeOf(rings) === rings) open.set(rings, [rings[0]!])
  for (const { hole, rings, isFilled } of holes) if (!isFilled) open.get(wholeOf(rings))!.push(hole)
  return { parts: [...open.values()], gaps }
}

/** Several areas joined, and for each what no other covers. */
export interface Overlaid { all: Parts; only: Parts[] }
/**
 * Joins two at a time, then what that gives, and keeps what more than one covers. That is far quicker than joining all the others for
 * each: what is covered once falls into pieces that belong to one area each.
 */
export async function overlay(areas: readonly Parts[], pause: () => Promise<void> | void = () => {}): Promise<Overlaid> {
  const join = async (some: readonly Parts[]): Promise<{ all: Parts; twice: Parts }> => {
    if (some.length < 2) return { all: some[0] ?? [], twice: [] }
    const half = some.length >> 1
    const [a, b] = [await join(some.slice(0, half)), await join(some.slice(half))]
    await pause()
    return { all: joinAreas([...a.all, ...b.all]), twice: joinAreas([...a.twice, ...b.twice, ...sharedBy(a.all, b.all)]) }
  }
  const { all, twice } = await join(areas)
  const once = without(all, twice).map((piece) => ({ piece, box: boundsOf(piece[0]!)! }))
  const only: Parts[] = []
  for (const parts of areas) {
    await pause()
    const boxes = parts.map(([outer]) => boundsOf(outer!)!)
    // Those of two areas can touch in a point and then be one piece.
    only.push(sharedBy(parts, once.filter(({ box }) => boxes.some((own) => meet(own, box))).map(({ piece }) => piece)))
  }
  return { all, only }
}
type Bounds = readonly [LngLat, LngLat]
const meet = (a: Bounds, b: Bounds) => a[0][0] <= b[1][0] && a[1][0] >= b[0][0] && a[0][1] <= b[1][1] && a[1][1] >= b[0][1]

/** What `all` with its filled gaps loses without what only one area covers, once gaps are filled again, and the gaps that are filled then. Only the surroundings are looked at. */
export function lostWithout(all: Parts, filled: Parts, only: Parts, upToSqMi: number): { lost: Parts; gaps: Parts } {
  if (!only.length) return { lost: [], gaps: filled }
  let around = boundsOf(only.flatMap(([outer]) => outer!))!
  const near = around
  for (const [, ...holes] of all) for (const hole of holes) {
    const own = boundsOf(hole)!
    // It can become part of a larger gap, which has to be whole to be seen as one.
    if (meet(own, near) && areaSqMi(gapIn(all, hole)) <= upToSqMi) around = boundsOf([...around, ...own])!
  }
  const now = inBox(all, [[around[0][0] - BESIDE, around[0][1] - BESIDE], [around[1][0] + BESIDE, around[1][1] + BESIDE]])
  // Taken out with a little more, or rounding would leave walls along the edge that close what is open.
  const left = fillGaps(without(now, joinAreas(aroundArea(only, MORE_MI))), upToSqMi)
  const isNear = ([outer]: LngLat[][]) => meet(boundsOf(outer!)!, near)
  return { lost: without(joinAreas([...only, ...filled.filter(isNear)]), left.gaps), gaps: [...filled.filter((gap) => !isNear(gap)), ...left.gaps] }
}
/** About 5 ft. */
const MORE_MI = 0.001
/** Degrees. */
const BESIDE = 0.01

/** The area in service during a stretch of a day, and the corridors that make it, by their places. */
export interface Step extends Stretch { parts: Parts }
/**
 * The joined area at every time of a day. What is in service all through several stretches is joined once for them all: it starts
 * with the whole day, and halves it again and again.
 */
export async function stepsOf(corridors: readonly Corridor[], day: DayType, pause: () => Promise<void> | void = () => {}, progress: (share: number) => void = () => {}): Promise<Step[]> {
  const stretches = inServiceBy(corridors, day)
  const steps: Step[] = []
  const split = async (some: readonly Stretch[], base: Parts, done: ReadonlySet<number>): Promise<void> => {
    await pause()
    const sets = some.map(({ running }) => new Set(running))
    const always = some[0]!.running.filter((i) => !done.has(i) && sets.every((set) => set.has(i)))
    const joined = always.length ? joinAreas([...base, ...always.flatMap((i) => corridors[i]!.parts)]) : base
    if (some.length < 2) {
      steps.push({ ...some[0]!, parts: joined })
      return progress(steps.length / stretches.length)
    }
    const [half, now] = [some.length >> 1, new Set([...done, ...always])]
    await split(some.slice(0, half), joined, now)
    await split(some.slice(half), joined, now)
  }
  if (stretches.length) await split(stretches, [], new Set())
  return steps
}
