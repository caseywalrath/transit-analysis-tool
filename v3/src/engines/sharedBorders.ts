// Draws areas that lie side by side with fewer points. A border that two of them share stays one border, so no gap opens between them.
import { simplify, type LngLat } from './paths.ts'

type Parts = LngLat[][][]
const keyOf = ([lng, lat]: LngLat) => `${lng},${lat}`

/** `feet` is how far a border may move. An area that would vanish keeps its shape. */
export function simplerTogether(areas: readonly Parts[], feet: number): Parts[] {
  // Borders meet where a point has more than two neighbors. Those points stay.
  const beside = new Map<string, Set<string>>()
  for (const ring of areas.flat(2)) {
    const keys = ring.map(keyOf)
    for (let i = 1; i < keys.length; i++) for (const [one, other] of [[keys[i - 1]!, keys[i]!], [keys[i]!, keys[i - 1]!]] as const) {
      const known = beside.get(one)
      if (known) known.add(other)
      else beside.set(one, new Set([other]))
    }
  }
  const drawn = new Map<string, LngLat[]>()
  /** The same from either side, as it always starts at the same end. */
  const simpler = (border: LngLat[]): LngLat[] => {
    const [first, last, second, beforeLast] = [border[0]!, border.at(-1)!, border[1]!, border.at(-2)!].map(keyOf) as [string, string, string, string]
    const isTurned = first > last || (first === last && second > beforeLast)
    const own = isTurned ? border.toReversed() : border
    const key = own.length > 2 ? `${keyOf(own[0]!)} ${keyOf(own[1]!)} ${keyOf(own.at(-1)!)}` : ''
    let found = drawn.get(key)
    if (!found || !key) drawn.set(key, (found = own.length > 2 ? simplify(own, feet) : own))
    return isTurned ? found.toReversed() : found
  }
  const ringOf = (ring: LngLat[]): LngLat[] => {
    const open = ring.slice(0, -1)
    const meets = open.flatMap((at, i) => (beside.get(keyOf(at))!.size > 2 ? [i] : []))
    // One that nothing else ends at starts at its westernmost point, whichever side it is seen from, and has to have another fixed point.
    const start = meets[0] ?? open.reduce((best, at, i) => (keyOf(at) < keyOf(open[best]!) ? i : best), 0)
    const turned = [...open.slice(start), ...open.slice(0, start)]
    const ends = meets.length > 1 ? meets.map((i) => i - start) : [0, farthest(turned)]
    const pieces = ends.map((from, i) => simpler([...turned.slice(from, ends[i + 1]), turned[ends[i + 1] ?? 0]!]))
    const joined = pieces.flatMap((piece) => piece.slice(0, -1))
    return joined.length > 2 ? [...joined, joined[0]!] : ring
  }
  return areas.map((parts) => parts.map((rings) => rings.map(ringOf)))
}
/** From the first point. Of two as far, the one whose place reads first, so that it does not depend on the direction. */
function farthest(open: readonly LngLat[]): number {
  const [x, y] = open[0]!
  let [best, most] = [1, -1]
  open.forEach(([lng, lat], i) => {
    const far = (lng - x) ** 2 + (lat - y) ** 2
    if (i && (far > most || (far === most && keyOf([lng, lat]) < keyOf(open[best]!)))) [best, most] = [i, far]
  })
  return best
}
