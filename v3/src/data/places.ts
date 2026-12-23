// Places and transit from OpenStreetMap, as the shapes of a layer for each kind. Runs in the worker.
import type { FileShape } from '../engines/files/shapes.ts'
import { distMi, type LngLat } from '../engines/paths.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import { placeKind, type PlaceKind } from '../project/places.ts'
import { FetchError } from './fetchJson.ts'
import { askElements, pathOf, type Element } from './overpass.ts'

export interface PlacesAsked { kinds: PlaceKind[]; box: Box }
/** Null when no server answered. */
export type PlacesFound = { kind: PlaceKind; shapes: FileShape[] }[] | null

export async function findPlaces({ kinds, box }: PlacesAsked): Promise<PlacesFound> {
  try {
    const found = await askElements(queryFor(kinds, box))
    return kinds.map((kind) => ({ kind, shapes: shapesIn(kind, found) }))
  } catch (error) {
    if (error instanceof FetchError) return null
    throw error
  }
}

const asPattern = (values: readonly string[]) => (values.length > 1 ? `~"^(${values.join('|')})$"` : `=${values[0]}`)
export function queryFor(kinds: readonly PlaceKind[], [west, south, east, north]: Box): string {
  const box = `(${south},${west},${north},${east})`
  const ask = (type: string, id: PlaceKind) => { const { tag: [key, ...values], named } = placeKind(id); return `${type}[${key}${asPattern(values)}]${named ? '[name]' : ''}${box};` }
  const [spots, lines] = [kinds.filter((id) => !placeKind(id).lines), kinds.filter((id) => placeKind(id).lines)]
  return [
    spots.length && `(${spots.map((id) => ask('nwr', id)).join('')});out tags center;`,
    lines.length && `(${lines.map((id) => ask('relation[type=route]', id)).join('')});out geom${box};`,
  ].filter(Boolean).join('')
}

export function shapesIn(kind: PlaceKind, elements: readonly Element[]): FileShape[] {
  const { tag: [key, ...values], lines } = placeKind(kind)
  const own = elements.filter(({ tags }) => values.includes(tags?.[key] ?? ''))
  return lines ? own.flatMap(routeShapes) : withoutTwins(own)
}

const fieldsOf = (fields: Record<string, string | undefined>) => Object.fromEntries(Object.entries(fields).filter((entry): entry is [string, string] => !!entry[1]))
const words = (text = '') => text.replaceAll('_', ' ').replaceAll(';', ', ')
/** `amenity=clinic` and the like only say again what the layer is. */
const DETAILS = ['social_facility', 'religion', 'healthcare:speciality']
function placeShape(element: Element): FileShape[] {
  const { lat, lon } = element.center ?? element
  if (lat === undefined || lon === undefined) return []
  const tags = element.tags ?? {}
  const { name, operator, ref } = tags
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ')
  return [{
    geometry: { type: 'point', at: [lon, lat] }, ...(name && { name }),
    fields: fieldsOf({ name, type: words(DETAILS.map((one) => tags[one]).find(Boolean)), address: [street, tags['addr:city']].filter(Boolean).join(', '), operator, ref }),
  }]
}
/** The same place is often there as its grounds and again as a point. */
const SAME_MI = 0.25
function withoutTwins(elements: readonly Element[]): FileShape[] {
  const found = elements.flatMap((element) => placeShape(element).map((shape) => ({ shape, isGrounds: element.type !== 'node', at: (shape.geometry as { at: LngLat }).at })))
  const grounds = new Map<string, LngLat[]>()
  for (const { shape: { name }, isGrounds, at } of found) if (isGrounds && name) grounds.set(name, [...grounds.get(name) ?? [], at])
  return found.flatMap(({ shape, isGrounds, at }) => (!isGrounds && grounds.get(shape.name ?? '')?.some((one) => distMi(one, at) < SAME_MI) ? [] : [shape]))
}

/** One shape for each unbroken stretch. */
function routeShapes({ tags = {}, members = [] }: Element): FileShape[] {
  const { name, ref, operator, network, colour = '' } = tags
  const paths: LngLat[][] = []
  for (const { type, role, geometry } of members) {
    const next = type === 'way' && !role?.startsWith('platform') ? pathOf(geometry) : []
    if (next.length < 2) continue
    const before = paths.at(-1)
    const isSame = (a: LngLat | undefined, b: LngLat | undefined) => !!a && !!b && a[0] === b[0] && a[1] === b[1]
    const [first, end] = [next[0], next.at(-1)]
    if (before && isSame(before.at(-1), first)) before.push(...next.slice(1))
    else if (before && isSame(before.at(-1), end)) before.push(...next.toReversed().slice(1))
    // The first way of all may be drawn against the direction of travel.
    else if (before && paths.length === 1 && isSame(before[0], first)) { before.reverse(); before.push(...next.slice(1)) }
    else if (before && paths.length === 1 && isSame(before[0], end)) { before.reverse(); before.push(...next.toReversed().slice(1)) }
    else paths.push([...next])
  }
  const fields = fieldsOf({ name, ref, type: words(tags.route), operator: operator ?? network })
  const color = /^#[0-9a-f]{6}$/i.test(colour) ? colour.toLowerCase() : undefined
  return paths.map((path) => ({ geometry: { type: 'line', path }, ...((name ?? ref) && { name: name ?? ref }), ...(color && { color }), fields }))
}
