// Outlines of cities, towns and counties, from the Census Bureau.
import type { LngLat } from '../engines/paths.ts'
import { askTigerweb, partsOf, type Shape } from './census.ts'

export type BoundaryKind = 'county' | 'city'
export interface Boundary { name: string; parts: LngLat[][][] }
const PLACES = 'Places_CouSub_ConCity_SubMCD/MapServer/'
/** Cities, then towns and townships that govern themselves, then other settlements. */
const CITY_LAYERS = [{ layer: `${PLACES}4` }, { layer: `${PLACES}1`, where: "FUNCSTAT='A'" }, { layer: `${PLACES}5` }]
/** Leaves out detail finer than about two meters. */
const DETAIL = '0.00002'

/** The county around a place, or the city, town or settlement of that name. Null when there is none. */
export async function boundaryAt(kind: BoundaryKind, name: string, [lng, lat]: LngLat): Promise<Boundary | null> {
  const ask = async ({ layer, where = '1=1' }: { layer: string; where?: string }): Promise<Boundary | null> => {
    const [found] = await askTigerweb<Shape>(layer, { where, geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', outFields: 'BASENAME,NAME', maxAllowableOffset: DETAIL, geometryPrecision: '6', f: 'geojson' })
    return found ? { name: String(found.properties[kind === 'county' ? 'NAME' : 'BASENAME']), parts: partsOf(found) } : null
  }
  if (kind === 'county') return ask({ layer: 'State_County/MapServer/1' })
  // One can lie inside another, like a settlement in a township. A city may go by a longer name than the one looked for.
  const found = await Promise.all(CITY_LAYERS.map(ask))
  return found.find((one) => one && plain(one.name) === plain(name)) ?? found[0] ?? null
}
const plain = (name: string) => name.toLowerCase().normalize('NFD').replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]/g, '')
