// The way along streets between two points, from OSRM's public servers.
import type { LngLat } from '../engines/paths.ts'
import { fetchJson } from './fetchJson.ts'

const SERVERS = ['https://router.project-osrm.org/route/v1/driving/', 'https://routing.openstreetmap.de/routed-car/route/v1/driving/']
const known = new Map<string, LngLat[]>()
const KEEP = 1000

/** Null when there is no way between them. Throws a FetchError when no server answers. */
export async function wayBetween(from: LngLat, to: LngLat, signal?: AbortSignal): Promise<LngLat[] | null> {
  const key = [from, to].map((point) => point.map((value) => value.toFixed(6)).join()).join(';')
  const before = known.get(key)
  if (before) return before
  let failure: unknown
  for (const server of SERVERS) {
    try {
      const data = await fetchJson(`${server}${key}?overview=full&geometries=geojson`, { signal, timeoutMs: 5000, retries: 0 }) as { code?: string; routes?: { geometry: { coordinates: LngLat[] } }[] }
      const way = data.code === 'Ok' ? data.routes?.[0]?.geometry.coordinates : undefined
      if (!way || way.length < 2) return null
      if (known.size >= KEEP) known.delete(known.keys().next().value!)
      known.set(key, way)
      return way
    } catch (error) {
      if (signal?.aborted) throw error
      failure = error
    }
  }
  throw failure
}
