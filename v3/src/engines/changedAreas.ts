// What changed between two networks on a map: where something is new, better, the same, worse or gone.
import { beyond, joinLeft, sharedBy } from './clip.ts'
import type { LngLat } from './paths.ts'

type Parts = LngLat[][][]
/** The classes of a map of changes, in their order. */
export const CHANGES = ['new', 'better', 'same', 'worse', 'gone'] as const

const isAlike = (a: Parts, b: Parts) => a === b || JSON.stringify(a) === JSON.stringify(b)
const shared = (a: Parts, b: Parts) => (isAlike(a, b) ? a : sharedBy(a, b))
/** `before` and `after` have the same classes, from the best, each with all of the better ones in it. One area for each of CHANGES. */
export function changedAreas(before: readonly Parts[], after: readonly Parts[]): Parts[] {
  const [was, is] = [before.at(-1) ?? [], after.at(-1) ?? []]
  const less = (a: Parts, b: Parts) => (isAlike(a, b) ? [] : beyond(a, b))
  const both = shared(was, is)
  /** Where one is of a better class than the other. */
  const ahead = (one: readonly Parts[], other: readonly Parts[]): Parts => joinLeft(one.slice(0, -1).flatMap((parts, i) => (isAlike(parts, other[i]!) ? [] : less(shared(parts, both), other[i]!))))
  const [better, worse] = [ahead(after, before), ahead(before, after)]
  return [less(is, was), better, less(both, [...better, ...worse]), worse, less(was, is)]
}

/** Trips that come this much more or less often, as a share of the minutes between them, are as frequent as before. */
const ALIKE = 0.1
/** The class of a street in CHANGES, by the minutes between trips. Null where nothing runs. */
export function changeOfEvery(before: number | null, after: number | null): number {
  if (before === null || after === null) return before === null ? 0 : 4
  if (Math.abs(after - before) <= Math.max(1, before * ALIKE)) return 2
  return after < before ? 1 : 3
}
/** The class of a value: `edges` are where it is no longer the same, and where the change is large, which belongs to the outer classes. */
export function changeOfValue(change: number, [some, much]: readonly [number, number]): number {
  const size = Math.abs(change)
  return size < some ? 2 : change > 0 ? (size < much ? 1 : 0) : size < much ? 3 : 4
}
