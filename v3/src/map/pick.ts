// What is under the pointer.
import type { Map as LibreMap, MapGeoJSONFeature, Point } from 'maplibre-gl'
import type { Id } from '../project/types.ts'
import type { Street } from '../view.ts'
import { HIT_LAYERS, STREET_LAYERS } from './layers.ts'

/** Ids of what is at a point, best first: exactly there before nearby, points before lines before polygons, higher in the list first. */
export function pick(map: LibreMap, at: Point, reach: number): Id[] {
  const layers = [...HIT_LAYERS]
  const exact = map.queryRenderedFeatures(at, { layers })
  const near = map.queryRenderedFeatures([[at.x - reach, at.y - reach], [at.x + reach, at.y + reach]], { layers: layers.filter((id) => !id.endsWith('fill')) })
  return [...new Set([...exact.sort(byRank), ...near.sort(byRank)].filter(isFilled).map(({ properties }) => properties.owner as Id))]
}
const rank = ({ layer }: MapGeoJSONFeature) => HIT_LAYERS.indexOf(layer.id)
const byRank = (a: MapGeoJSONFeature, b: MapGeoJSONFeature) => rank(a) - rank(b) || b.properties.sort - a.properties.sort
/** The study area is only its edge: a click inside it goes to the map. */
const isFilled = ({ layer, properties }: MapGeoJSONFeature) => layer.id !== 'polygon-fill' || properties.fill > 0

/** Which shape of a result is at a point, by its place. */
export function pickRow(map: LibreMap, at: Point, reach: number, id: Id): number | null {
  const layers = HIT_LAYERS.filter((name) => name.startsWith('result'))
  const isIts = ({ properties }: MapGeoJSONFeature) => properties.owner === id
  const found = map.queryRenderedFeatures(at, { layers }).find(isIts) ?? map.queryRenderedFeatures([[at.x - reach, at.y - reach], [at.x + reach, at.y + reach]], { layers: layers.filter((name) => !name.endsWith('fill')) }).find(isIts)
  return found ? found.properties.shape as number : null
}

/** What clicking a unit of a result or layer chooses: first all of it, then the unit, and that one again goes back to all of it. */
export const deeper = (isSelected: boolean, shapes: readonly number[], unit: number): number[] =>
  (!isSelected || (shapes.length === 1 && shapes[0] === unit) ? [] : [unit])

/** The first of these, or on another click at the same spot the one after what is selected. */
export const nextOf = (found: readonly Id[], selected: Id | undefined, again: boolean): Id | null =>
  found[again && selected ? (found.indexOf(selected) + 1) % found.length : 0] ?? null

/** A street around the selected points. */
export function pickStreet(map: LibreMap, at: Point, reach: number): Street | null {
  const [found] = map.queryRenderedFeatures([[at.x - reach, at.y - reach], [at.x + reach, at.y + reach]], { layers: [...STREET_LAYERS] })
  if (!found) return null
  const { street, name, kind } = found.properties
  return { id: street as number, ...(name && { name: name as string }), closed: kind === 'closed' }
}
