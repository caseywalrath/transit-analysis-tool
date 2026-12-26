// What was used in this browser and when, so that Search can offer it again. It holds ids, never names, and is no part of a project.
import { readValue, writeValue } from '../../storage.ts'

const NAME = 'search.used'
const DAY = 86_400_000
/** Used longer ago than this, it is something to remember rather than something recent. */
const LATELY = 28 * DAY
/** The latest ones are kept. */
const MOST = 100
type Use = readonly [at: number, times: number]

/** Anything unreadable counts as no history. */
function read(): Map<string, Use> {
  try {
    const saved = JSON.parse(readValue(NAME) ?? '{}') as unknown
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return new Map()
    return new Map(Object.entries(saved).filter((entry): entry is [string, Use] => Array.isArray(entry[1]) && entry[1].length === 2 && entry[1].every((one) => Number.isFinite(one))))
  } catch {
    return new Map()
  }
}

/** Reads what is saved first, since another tab can have written meanwhile. */
export function noteUse(id: string, now = Date.now()): void {
  const uses = read()
  uses.set(id, [now, (uses.get(id)?.[1] ?? 0) + 1])
  const latest = [...uses].sort(([, [a]], [, [b]]) => b - a).slice(0, MOST)
  writeValue(NAME, JSON.stringify(Object.fromEntries(latest)))
}

/** Ids used lately, the latest first, and those only used before, the most used first. */
export function usedLately(now = Date.now()): { recent: string[]; before: string[] } {
  const uses = [...read()]
  const isRecent = ([, [at]]: [string, Use]) => now - at <= LATELY
  return {
    recent: uses.filter(isRecent).sort(([, [a]], [, [b]]) => b - a).map(([id]) => id),
    before: uses.filter((use) => !isRecent(use)).sort(([, [atA, a]], [, [atB, b]]) => b - a || atB - atA).map(([id]) => id),
  }
}
