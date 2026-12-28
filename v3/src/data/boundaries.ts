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
/** Of drawings that only have to look right: about 100 yards. */
const COARSE = '0.001'
/** Cities and settlements by their seven digits, and towns by their ten. Leaves out any that is not found, and all while the server does not answer. */
export async function outlinesOf(ids: readonly string[]): Promise<Map<string, LngLat[][][]>> {
  const [cities, towns] = [7, 10].map((digits) => ids.filter(({ length }) => length === digits)) as [string[], string[]]
  const asked = [[`${PLACES}4`, cities], [`${PLACES}5`, cities], [`${PLACES}1`, towns]] as const
  const found = await Promise.all(asked.map(([layer, own]) => (own.length
    ? askTigerweb<Shape>(layer, { where: `GEOID IN (${own.map((id) => `'${id}'`).join()})`, outFields: 'GEOID', maxAllowableOffset: COARSE, geometryPrecision: '4', f: 'geojson' }).catch(() => [])
    : [])))
  return new Map(found.flat().map((shape) => [String(shape.properties.GEOID), partsOf(shape)]))
}
const plain = (name: string) => name.toLowerCase().normalize('NFD').replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]/g, '')
