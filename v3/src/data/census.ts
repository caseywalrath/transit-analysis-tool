// Census areas, blocks and residents. Areas and blocks are those of 2020, with their counts from that year.
import { CENSUS_KEY } from '../config.ts'
import { boundsOf, type LngLat } from '../engines/paths.ts'
import type { Block, CensusArea, Estimate } from '../engines/people.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import type { Study } from '../project/types.ts'
import { keep, readKept } from './cache.ts'
import { FetchError, fetchJson } from './fetchJson.ts'
import { squareSource } from './squares.ts'

type Level = Study['census']['level']
export interface Shape { properties: Record<string, string | number | null>; geometry: { type: 'Polygon'; coordinates: LngLat[][] } | { type: 'MultiPolygon'; coordinates: LngLat[][][] } }
export const partsOf = ({ geometry }: Shape): LngLat[][][] => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)

const TIGERWEB = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/'
/** Asks the Census Bureau's map server. It reports most of its troubles inside an ordinary answer. */
export async function askTigerweb<T>(layer: string, query: Record<string, string>): Promise<T[]> {
  const answer = await fetchJson(`${TIGERWEB}${layer}/query?${new URLSearchParams({ where: '1=1', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', ...query })}`, { timeoutMs: 45_000 }) as { features?: T[]; exceededTransferLimit?: boolean; properties?: { exceededTransferLimit?: boolean } } | null
  if (!Array.isArray(answer?.features)) throw new FetchError('busy', 'The map server had an error')
  if (answer.exceededTransferLimit || answer.properties?.exceededTransferLimit) throw new FetchError('badData', 'The map server left some out')
  return answer.features
}
const inBox = (box: Box) => ({ geometry: box.join(), geometryType: 'esriGeometryEnvelope' })

// The layers of 2020 carry the counts of 2020, which the current ones do not.
const areasFrom = (name: string, layer: number) => squareSource<CensusArea>({
  name, size: 0.05, most: 4, days: Infinity,
  fetch: async (box) => (await askTigerweb<Shape>(`Tracts_Blocks/MapServer/${layer}`, { ...inBox(box), outFields: 'GEOID,POP100,HU100', geometryPrecision: '6', f: 'geojson' }))
    .map((shape) => ({ geoid: String(shape.properties.GEOID), pop: Number(shape.properties.POP100), homes: Number(shape.properties.HU100), parts: partsOf(shape) })),
  boxOf: ({ parts }) => boundsOf(parts.flatMap(([outer]) => outer!))!.flat() as unknown as Box,
  idOf: ({ geoid }) => geoid,
})
/** The census areas in the map squares that some boxes touch. */
export const areasNear: Record<Level, ReturnType<typeof areasFrom>> = { blockGroup: areasFrom('blockGroups', 11), tract: areasFrom('tracts', 10) }

interface BlockRow { attributes: { GEOID: string; INTPTLAT: string; INTPTLON: string; POP100: number; HU100: number } }
export const blocksNear = squareSource<Block>({
  name: 'blocks', size: 0.05, most: 4, days: Infinity,
  fetch: async (box) => (await askTigerweb<BlockRow>('Tracts_Blocks/MapServer/2', { ...inBox(box), outFields: 'GEOID,INTPTLAT,INTPTLON,POP100,HU100', returnGeometry: 'false', f: 'json' }))
    .map(({ attributes: { GEOID, INTPTLAT, INTPTLON, POP100, HU100 } }) => ({ geoid: GEOID, at: [Number(INTPTLON), Number(INTPTLAT)], pop: POP100, homes: HU100 })),
  boxOf: ({ at: [lng, lat] }) => [lng, lat, lng, lat],
  idOf: ({ geoid }) => geoid,
})

// ---- Residents ----

const RESIDENTS = 'B01003_001E,B01003_001M'
/** The survey counts Connecticut by planning region, and the 2020 census by county. Tract numbers are the same in both. */
const CONNECTICUT = '09'
const matching = (geoid: string) => (geoid.startsWith(CONNECTICUT) ? CONNECTICUT + geoid.slice(5) : geoid)
const placeOf = (geoid: string) => (geoid.startsWith(CONNECTICUT) ? CONNECTICUT : geoid.slice(0, 5))
type Figures = Record<string, Estimate>
/** In place of a margin of error, where the figure was made to match another count. */
const EXACT = -555555555
const asked = new Map<string, Promise<Figures>>()

/** Residents of census areas in the five years up to `year`, by the American Community Survey. Leaves out any it has no figure for. */
export async function residentsOf(geoids: readonly string[], level: Level, year: number): Promise<ReadonlyMap<string, Estimate>> {
  const places = [...new Set(geoids.map(placeOf))]
  const all = Object.assign({}, ...await Promise.all(places.map((place) => surveyOf(place, level, year)))) as Figures
  return new Map(geoids.flatMap((geoid) => {
    const figure = all[matching(geoid)]
    return figure === undefined ? [] : [[geoid, figure]]
  }))
}

/** Every area of a county, or of Connecticut. */
function surveyOf(place: string, level: Level, year: number): Promise<Figures> {
  const name = `survey:${year}:${level}:${place}:${RESIDENTS}`
  let asking = asked.get(name)
  if (!asking) {
    asked.set(name, asking = (async () => {
      const kept = await readKept<Figures>(name)
      if (kept) return kept.value
      const [state, county] = [place.slice(0, 2), place.slice(2) || '*']
      const within = level === 'tract' ? `for=tract:*&in=state:${state}&in=county:${county}` : `for=block%20group:*&in=state:${state}&in=county:${county}&in=tract:*`
      const rows = await fetchJson(`https://api.census.gov/data/${year}/acs/acs5?get=${RESIDENTS}&${within}&key=${CENSUS_KEY}`, { timeoutMs: 45_000 }) as [string | null, string | null, ...string[]][]
      if (!Array.isArray(rows)) throw new FetchError('badData', 'The survey did not return a table')
      const figures = Object.fromEntries(rows.slice(1).flatMap(([figure, error, ...codes]) => {
        const value = Number(figure ?? NaN)
        const margin = Number(error ?? NaN)
        // Large negative numbers stand for reasons there is no figure.
        return value >= 0 ? [[matching(codes.join('')), { value, margin: margin >= 0 ? margin : margin === EXACT ? 0 : null }]] : []
      }))
      void keep(name, figures)
      return figures
    })())
    asking.catch(() => asked.delete(name))
  }
  return asking
}
