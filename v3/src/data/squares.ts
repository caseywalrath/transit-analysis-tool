// Downloads by map square: what lies around a place is fetched once, a few squares at a time, and kept.
import { boundsOf, type LngLat } from '../engines/paths.ts'
import { squareKey, squareRect, squaresForBoxes, type Box, type Square } from '../engines/prefetchGrid.ts'
import { keep, readKept } from './cache.ts'

interface SquareSource<T> {
  /** Its name in the cache. Change it when T changes. */
  name: string
  /** Degrees across and down a square. */
  size: number
  /** Squares across and down that one request may cover. */
  most: number
  /** How old something kept can be before it is fetched again. */
  days: number
  /** Everything at least partly in a box. */
  fetch: (box: Box) => Promise<T[]>
  boxOf: (one: T) => Box
  idOf: (one: T) => string | number
}
const DAY_MS = 86_400_000
/** Squares held in memory. */
const HELD = 80

/** Returns a function that gives everything in the squares some boxes touch, each thing once. The same squares give the same list. */
export function squareSource<T>({ name, size, most, days, fetch, boxOf, idOf }: SquareSource<T>) {
  const held = new Map<string, Promise<T[]>>()
  let last: { squares: string; found: T[] } | null = null

  return async (boxes: readonly Box[], pause: () => Promise<void>): Promise<readonly T[]> => {
    const squares = squaresForBoxes(boxes, size)
    const id = squares.map(({ key }) => key).join()
    if (last?.squares === id) return last.found

    // Taken from `held` at once, since a download that fails is not held for long.
    const taken = new Map<string, Promise<T[]>>()
    const take = (key: string): boolean => {
      const found = held.get(key)
      if (found) taken.set(key, found)
      return !!found
    }
    const old = new Map<string, T[]>()
    await Promise.all(squares.map(async ({ key }) => {
      if (take(key)) return
      const kept = await readKept<T[]>(`${name}:${key}`)
      if (take(key) || !kept) return
      if (Date.now() - kept.at >= days * DAY_MS) return old.set(key, kept.value)
      held.set(key, Promise.resolve(kept.value))
      take(key)
    }))
    for (const group of rectangles(squares.filter(({ key }) => !taken.has(key)), most)) {
      await pause()
      // Another run may have asked for them meanwhile.
      if (group.filter(({ key }) => take(key)).length === group.length) continue
      const rects = group.map(({ col, row }) => squareRect(col, row, size))
      const asked = fetch(around(rects))
      group.forEach(({ key }, i) => {
        const found = asked.then((all) => {
          const inside = all.filter((one) => meets(boxOf(one), rects[i]!))
          void keep(`${name}:${key}`, inside)
          return inside
        }).catch((error: unknown) => {
          held.delete(key)
          // What was kept is better than nothing, and is tried again next time.
          const before = old.get(key)
          if (before) return before
          throw error
        })
        found.catch(() => {})
        held.set(key, found)
        taken.set(key, found)
      })
      await asked.catch(() => {})
    }
    const seen = new Map<string | number, T>()
    for (const all of await Promise.all(taken.values())) for (const one of all) seen.set(idOf(one), one)
    const wanted = new Set(squares.map(({ key }) => key))
    for (const key of [...held.keys()].slice(0, Math.max(0, held.size - HELD))) if (!wanted.has(key)) held.delete(key)
    last = { squares: id, found: [...seen.values()] }
    return last.found
  }
}

const around = (rects: readonly Box[]): Box =>
  [Math.min(...rects.map(([west]) => west)), Math.min(...rects.map(([, south]) => south)), Math.max(...rects.map(([, , east]) => east)), Math.max(...rects.map(([, , , north]) => north))]
export const boxOf = (path: readonly LngLat[]) => boundsOf(path)!.flat() as unknown as Box
export const meets = (a: Box, b: Box): boolean => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]

/** Puts squares together in rectangles, so that one request can bring several. */
export function rectangles(squares: readonly Square[], most: number): Square[][] {
  const left = new Map(squares.map((square) => [square.key, square]))
  const groups: Square[][] = []
  for (const { col, row, key } of squares) {
    if (!left.has(key)) continue
    const group: Square[] = []
    let across = 0
    for (let down = 0; down < most; down++) {
      const next: Square[] = []
      while (next.length < (across || most)) {
        const square = left.get(squareKey(col + next.length, row + down))
        if (!square) break
        next.push(square)
      }
      if (!next.length || next.length < across) break
      across = next.length
      group.push(...next)
    }
    for (const square of group) left.delete(square.key)
    groups.push(group)
  }
  return groups
}
