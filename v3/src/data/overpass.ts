// Questions to OpenStreetMap through Overpass, whose servers are free, shared and often busy: one at a time, then the next server.
import type { LngLat } from '../engines/paths.ts'
import { FetchError, fetchJson } from './fetchJson.ts'

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
const TIMEOUT_SEC = 25

export interface FoundWay { id: number; tags: Record<string, string>; path: LngLat[] }
let last: Promise<unknown> = Promise.resolve()

/** The ways a query finds. It must end with `out tags geom;`. Throws a FetchError when no server answers. */
export function askOverpass(query: string, signal?: AbortSignal): Promise<FoundWay[]> {
  const answer = last.then(() => ask(query, signal))
  last = answer.catch(() => {})
  return answer
}

async function ask(query: string, signal?: AbortSignal): Promise<FoundWay[]> {
  let failure: unknown
  for (const server of SERVERS) {
    try {
      return parseWays(await fetchJson(`${server}?data=${encodeURIComponent(`[out:json][timeout:${TIMEOUT_SEC}];${query}`)}`, { signal, timeoutMs: (TIMEOUT_SEC + 5) * 1000, retries: 0 }))
    } catch (error) {
      if (signal?.aborted) throw error
      failure = error
    }
  }
  throw failure
}

export function parseWays(data: unknown): FoundWay[] {
  const { elements, remark } = (data ?? {}) as { remark?: string; elements?: { id?: number; tags?: Record<string, string>; geometry?: ({ lat: number; lon: number } | null)[] }[] }
  // Out of time or memory, it still answers, with only some of the ways.
  if (!Array.isArray(elements) || remark?.includes('error')) throw new FetchError('busy', remark ?? 'No answer')
  return elements.flatMap(({ id = 0, tags = {}, geometry }) => {
    const path = (geometry ?? []).flatMap((point): LngLat[] => (point ? [[point.lon, point.lat]] : []))
    return path.length > 1 ? [{ id, tags, path }] : []
  })
}
