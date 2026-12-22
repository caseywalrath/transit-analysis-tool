// Finds places by name through Nominatim (OpenStreetMap's search). A typed coordinate pair is read here and needs no request.
import { parse } from '../engines/coordParse.ts'
import type { LngLat } from '../engines/paths.ts'
import type { BoundaryKind } from './boundaries.ts'
import { FetchError, fetchJson } from './fetchJson.ts'

export interface Place {
  name: string
  context: string
  at: LngLat
  /** Southwest corner, then northeast corner. */
  bounds?: [LngLat, LngLat]
  zoom: number
  /** Set where the Census Bureau has its outline. */
  boundary?: BoundaryKind
}

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const RESULT_LIMIT = 5
const VIEW_DEGREES = 2
const COORDINATE_ZOOM = 16
const DEFAULT_ZOOM = 13

// Streets and buildings are close, countries far. A kind not listed here uses DEFAULT_ZOOM.
const ZOOM_BY_KIND = new Map<string, number>([
  ['continent', 3], ['country', 5], ['state', 7], ['county', 9], ['city', 12], ['town', 12], ['village', 13],
  ['hamlet', 14], ['district', 13], ['locality', 14], ['neighbourhood', 14], ['suburb', 14], ['borough', 13],
  ['quarter', 14], ['road', 16], ['street', 16], ['house', 17], ['building', 17], ['residential', 15], ['postcode', 13],
])

// Residential and building results keep their own type; other results report their address type.
const OWN_KINDS: ReadonlySet<string> = new Set(['residential', 'house', 'building'])

interface Address {
  city?: string
  town?: string
  village?: string
  county?: string
  state?: string
  country?: string
  country_code?: string
}

const SETTLEMENTS: ReadonlySet<string> = new Set(['city', 'town', 'village', 'hamlet', 'borough', 'municipality', 'township'])

// The fields read from each result; the service sends more.
interface RawResult {
  name?: string
  display_name?: string
  lat?: string
  lon?: string
  type?: string
  addresstype?: string
  boundingbox?: unknown
  address?: Address
}

const kindOf = (item: RawResult): string => {
  const type = item.type ?? ''
  return OWN_KINDS.has(type) ? type : item.addresstype || type || 'place'
}

// Without a name, the first part of the full address stands in for it.
const nameOf = (item: RawResult): string => item.name || (item.display_name ?? '').split(',')[0] || ''

// A part that repeats the name is left out, so "Boulder, Boulder" shows once.
function contextOf(item: RawResult, name: string): string {
  const address: Address = item.address ?? {}
  const keep = (part: string | undefined): part is string => Boolean(part) && part !== name
  const settlement = [address.city, address.town, address.village].find(keep)
  const country = address.country_code === 'us' ? undefined : address.country
  return [settlement, address.county, address.state, country].filter(keep).join(', ')
}

// The service's bounding box is [south, north, west, east], as text.
function boundsOf(box: unknown): [LngLat, LngLat] | undefined {
  if (!Array.isArray(box) || box.length !== 4) return undefined
  const values = box.map((value) => Number.parseFloat(value))
  if (!values.every(Number.isFinite)) return undefined
  const [south, north, west, east] = values as [number, number, number, number]
  return [[west, south], [east, north]]
}

/** Turns the service's list of results into places, dropping any without coordinates or with a name and context already listed. */
export function parsePlaces(data: unknown): Place[] {
  if (!Array.isArray(data)) throw new FetchError('badData', 'Place search did not return a list')
  const seen = new Set<string>()
  const places: Place[] = []
  for (const raw of data) {
    if (typeof raw !== 'object' || raw === null) continue
    const item = raw as RawResult
    const lat = Number.parseFloat(item.lat ?? '')
    const lon = Number.parseFloat(item.lon ?? '')
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const name = nameOf(item)
    const context = contextOf(item, name)
    const key = JSON.stringify([name, context])
    if (seen.has(key)) continue
    seen.add(key)
    const place: Place = { name, context, at: [lon, lat], zoom: ZOOM_BY_KIND.get(kindOf(item)) ?? DEFAULT_ZOOM }
    const bounds = boundsOf(item.boundingbox)
    if (bounds) place.bounds = bounds
    const kind = kindOf(item)
    if (item.address?.country_code === 'us' && (kind === 'county' || SETTLEMENTS.has(kind))) place.boundary = kind === 'county' ? 'county' : 'city'
    places.push(place)
  }
  return places
}

/** Places matching `text`, biased toward the view around `near` (lng, lat). A typed coordinate pair is one place, with no request. */
export async function searchPlaces(text: string, near: LngLat, signal?: AbortSignal): Promise<Place[]> {
  const query = text.trim()
  if (!query) return []
  const pair = parse(query)
  if (pair) {
    return [{ name: `${pair.lat.toFixed(5)}, ${pair.lon.toFixed(5)}`, context: '', at: [pair.lon, pair.lat], zoom: COORDINATE_ZOOM }]
  }
  const [lng, lat] = near
  // Nominatim's viewbox is left, top, right, bottom.
  const view = [lng - VIEW_DEGREES, lat + VIEW_DEGREES, lng + VIEW_DEGREES, lat - VIEW_DEGREES].join(',')
  const url = `${NOMINATIM_URL}?format=json&addressdetails=1&limit=${RESULT_LIMIT}&q=${encodeURIComponent(query)}&viewbox=${view}&bounded=0`
  return parsePlaces(await fetchJson(url, { signal }))
}
