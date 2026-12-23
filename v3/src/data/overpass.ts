// Questions to OpenStreetMap through Overpass, whose servers are free, shared and often busy: one at a time, then the next server.
import type { LngLat } from '../engines/paths.ts'
import { FetchError, fetchJson } from './fetchJson.ts'

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
const TIMEOUT_SEC = 25

interface Spot { lat: number; lon: number }
/** As the servers send them. */
export interface Element {
  type?: 'node' | 'way' | 'relation'
  id?: number
  tags?: Record<string, string>
  lat?: number
  lon?: number
  center?: Spot
  /** Points outside the box asked about are null. */
  geometry?: (Spot | null)[]
  members?: { type?: string; role?: string; geometry?: (Spot | null)[] }[]
}
export interface FoundWay { id: number; tags: Record<string, string>; path: LngLat[] }
let last: Promise<unknown> = Promise.resolve()

/** What a query finds. Throws a FetchError when no server answers. */
export function askElements(query: string, signal?: AbortSignal): Promise<Element[]> {
  const answer = last.then(() => ask(query, signal))
  last = answer.catch(() => {})
  return answer
}
/** The ways a query finds. It must end with `out tags geom;`. */
export const askOverpass = async (query: string, signal?: AbortSignal): Promise<FoundWay[]> => waysIn(await askElements(query, signal))

async function ask(query: string, signal?: AbortSignal): Promise<Element[]> {
  let failure: unknown
  for (const server of SERVERS) {
    try {
      return elementsIn(await fetchJson(`${server}?data=${encodeURIComponent(`[out:json][timeout:${TIMEOUT_SEC}];${query}`)}`, { signal, timeoutMs: (TIMEOUT_SEC + 5) * 1000, retries: 0 }))
    } catch (error) {
      if (signal?.aborted) throw error
      failure = error
    }
  }
  throw failure
}

function elementsIn(data: unknown): Element[] {
  const { elements, remark } = (data ?? {}) as { remark?: string; elements?: Element[] }
  // Out of time or memory, it still answers, with only some of them.
  if (!Array.isArray(elements) || remark?.includes('error')) throw new FetchError('busy', remark ?? 'No answer')
  return elements
}
export const pathOf = (geometry: Element['geometry']): LngLat[] => (geometry ?? []).flatMap((point): LngLat[] => (point ? [[point.lon, point.lat]] : []))
const waysIn = (elements: readonly Element[]): FoundWay[] => elements.flatMap(({ id = 0, tags = {}, geometry }) => {
  const path = pathOf(geometry)
  return path.length > 1 ? [{ id, tags, path }] : []
})
export const parseWays = (data: unknown): FoundWay[] => waysIn(elementsIn(data))
