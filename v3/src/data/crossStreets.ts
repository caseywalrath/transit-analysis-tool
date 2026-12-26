// Named streets near a path, from OpenStreetMap through Overpass, to place and name stops.
import { FT_PER_MI, MI_PER_DEG, type LngLat } from '../engines/paths.ts'
import type { Street } from '../engines/stopPlacing.ts'
import { keep, readKept } from './cache.ts'
import { askOverpass } from './overpass.ts'

const KINDS = 'trunk|primary|secondary|tertiary|unclassified|residential|living_street'
/** Meters around the simplified path. Wider than the simplifying error, so nothing on the real path is missed. */
const AROUND = 40
const known = new Map<string, Street[]>()
/** How long the browser keeps them. */
const DAYS = 30

export async function streetsAlong(path: readonly LngLat[], signal?: AbortSignal): Promise<Street[]> {
  const line = simplify(path, 60).map(([lng, lat]) => `${lat.toFixed(5)},${lng.toFixed(5)}`).join()
  const before = known.get(line)
  if (before) return before
  const name = `crossStreets:${line}`
  const kept = await readKept<Street[]>(name)
  const isRecent = kept && Date.now() - kept.at < DAYS * 86_400_000
  const streets = isRecent ? kept.value : parseStreets(await askOverpass(`way(around:${AROUND},${line})[highway~"^(${KINDS})$"][name];out tags geom;`, signal))
  if (!isRecent) void keep(name, streets)
  if (known.size > 50) known.clear()
  known.set(line, streets)
  return streets
}

const parseStreets = (found: Awaited<ReturnType<typeof askOverpass>>): Street[] =>
  found.flatMap(({ tags, path }) => (tags.name ? [{ name: tags.name, path }] : []))

/** Leaves out points closer than this many feet to the line without them. */
export function simplify(path: readonly LngLat[], feet: number): LngLat[] {
  if (path.length < 3) return [...path]
  const [[ax, ay], [bx, by]] = [path[0]!, path.at(-1)!]
  const k = Math.cos((ay * Math.PI) / 180)
  const [dx, dy] = [(bx - ax) * k, by - ay]
  const square = dx * dx + dy * dy
  let [far, worst] = [0, feet / (MI_PER_DEG * FT_PER_MI)]
  path.forEach(([x, y], i) => {
    const [px, py] = [(x - ax) * k, y - ay]
    const t = square ? Math.min(1, Math.max(0, (px * dx + py * dy) / square)) : 0
    const away = Math.hypot(px - dx * t, py - dy * t)
    if (away > worst) [far, worst] = [i, away]
  })
  return far ? [...simplify(path.slice(0, far + 1), feet).slice(0, -1), ...simplify(path.slice(far), feet)] : [path[0]!, path.at(-1)!]
}
