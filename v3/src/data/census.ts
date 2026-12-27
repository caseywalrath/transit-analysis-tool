// Census areas, blocks and residents. Areas and blocks are those of 2020, with their counts from that year.
import { CENSUS_KEY } from '../config.ts'
import { boundsOf, type LngLat } from '../engines/paths.ts'
import type { Block, CensusArea, Estimate } from '../engines/people.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import type { Survey, SurveyRow } from '../engines/profile.ts'
import type { Study } from '../project/types.ts'
import { keep, readKept } from './cache.ts'
import { FetchError, fetchJson } from './fetchJson.ts'
import { regionOf } from './regions.ts'
import { createShelf } from './shelf.ts'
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
const LAYERS: Record<Level, number> = { blockGroup: 11, tract: 10 }
const areasFrom = (name: string, layer: string) => squareSource<CensusArea>({
  name, size: 0.05, most: 4, days: Infinity,
  fetch: async (box) => (await askTigerweb<Shape>(layer, { ...inBox(box), outFields: 'GEOID,POP100,HU100', geometryPrecision: '6', f: 'geojson' }))
    .map((shape) => ({ geoid: String(shape.properties.GEOID), pop: Number(shape.properties.POP100), homes: Number(shape.properties.HU100), parts: partsOf(shape) })),
  boxOf: ({ parts }) => boundsOf(parts.flatMap(([outer]) => outer!))!.flat() as unknown as Box,
  idOf: ({ geoid }) => geoid,
})
/** The census areas in the map squares that some boxes touch. */
export const areasNear: Record<Level, ReturnType<typeof areasFrom>> = { blockGroup: areasFrom('blockGroups', `Tracts_Blocks/MapServer/${LAYERS.blockGroup}`), tract: areasFrom('tracts', `Tracts_Blocks/MapServer/${LAYERS.tract}`) }
/** Those of 2010, which surveys up to 2019 go by. Their counts are of 2010. */
export const areasOf2010: Record<Level, ReturnType<typeof areasFrom>> = { blockGroup: areasFrom('blockGroups2010', 'tigerWMS_Census2010/MapServer/16'), tract: areasFrom('tracts2010', 'tigerWMS_Census2010/MapServer/14') }

/** Tracts or block groups by their ids. Leaves out those that were not there in 2020. */
export async function shapesOf(geoids: readonly string[], level: Level): Promise<Map<string, LngLat[][][]>> {
  const found = new Map<string, LngLat[][][]>()
  const batches = Array.from({ length: Math.ceil(geoids.length / 100) }, (_, i) => geoids.slice(i * 100, (i + 1) * 100))
  // A few at a time, so that the server keeps answering.
  await Promise.all([0, 1, 2, 3].map(async (first) => {
    for (let i = first; i < batches.length; i += 4) {
      const shapes = await askTigerweb<Shape>(`Tracts_Blocks/MapServer/${LAYERS[level]}`, { where: `GEOID IN (${batches[i]!.map((geoid) => `'${geoid}'`).join()})`, outFields: 'GEOID', geometryPrecision: '5', f: 'geojson' })
      for (const shape of shapes) found.set(String(shape.properties.GEOID), partsOf(shape))
    }
  }))
  return found
}

interface BlockRow { attributes: { GEOID: string; INTPTLAT: string; INTPTLON: string; POP100: number; HU100: number } }
const blocksFrom = (name: string, layer: string) => squareSource<Block>({
  name, size: 0.05, most: 4, days: Infinity,
  fetch: async (box) => (await askTigerweb<BlockRow>(layer, { ...inBox(box), outFields: 'GEOID,INTPTLAT,INTPTLON,POP100,HU100', returnGeometry: 'false', f: 'json' }))
    .map(({ attributes: { GEOID, INTPTLAT, INTPTLON, POP100, HU100 } }) => ({ geoid: GEOID, at: [Number(INTPTLON), Number(INTPTLAT)], pop: POP100, homes: HU100 })),
  boxOf: ({ at: [lng, lat] }) => [lng, lat, lng, lat],
  idOf: ({ geoid }) => geoid,
})
export const blocksNear = blocksFrom('blocks', 'Tracts_Blocks/MapServer/2')
export const blocksOf2010 = blocksFrom('blocks2010', 'tigerWMS_Census2010/MapServer/18')

// ---- The survey ----

/** The survey counts Connecticut by planning region, and the 2020 census by county. Tract numbers are the same in both. */
const CONNECTICUT = '09'
const matching = (geoid: string) => (geoid.startsWith(CONNECTICUT) ? CONNECTICUT + geoid.slice(5) : geoid)
const placeOf = (geoid: string) => (geoid.startsWith(CONNECTICUT) ? CONNECTICUT : geoid.slice(0, 5))
/** In place of a margin of error, where the figure was made to match another count. */
const EXACT = -555555555
/** The Census Bureau answers for 50 columns at a time, and a cell takes two. */
const MOST_CELLS = 24
type Rows = Record<string, SurveyRow>
/** A figure takes about 16 bytes, and an area about 150 besides. */
const asked = createShelf<Rows>('survey', (rows) => Object.values(rows).reduce((sum, row) => sum + 150 + 16 * row.length, 0))

/** Cells such as "B01003_001" for census areas, in the five years up to `year`, by the American Community Survey. */
export async function surveyOf(geoids: readonly string[], level: Level, year: number, cells: readonly string[]): Promise<Survey> {
  const places = [...new Set(geoids.map(placeOf))]
  const batches = Array.from({ length: Math.ceil(cells.length / MOST_CELLS) }, (_, i) => cells.slice(i * MOST_CELLS, (i + 1) * MOST_CELLS))
  const found = await Promise.all(batches.map(async (batch) => Object.assign({}, ...await Promise.all(places.map((place) => countyOf(place, level, year, batch)))) as Rows))
  return {
    cells,
    rows: new Map(geoids.flatMap((geoid) => {
      const rows = found.map((batch) => batch[matching(geoid)])
      return rows.every((row) => row) ? [[geoid, rows.flatMap((row) => row!)]] : []
    })),
  }
}
const RESIDENTS = ['B01003_001']
/** Leaves out any it has no figure for. */
export async function residentsOf(geoids: readonly string[], level: Level, year: number): Promise<ReadonlyMap<string, Estimate>> {
  const { rows } = await surveyOf(geoids, level, year, RESIDENTS)
  return new Map([...rows].flatMap(([geoid, [value, margin]]) => (typeof value === 'number' ? [[geoid, { value, margin: margin ?? null }]] : [])))
}

/** Cells for whole counties by their five digits, or for all counties of a state by its two. One row for each. */
export async function countiesOf(all: readonly string[], year: number, cells: readonly string[]): Promise<SurveyRow[]> {
  // Connecticut's regions have figures since 2022.
  const counties = all.filter((county) => year >= 2022 || county === CONNECTICUT || !county.startsWith(CONNECTICUT))
  const states = [...new Set(counties.map((county) => county.slice(0, 2)))]
  const places = states.map((state) => state + (counties.includes(state) ? '' : counties.filter((county) => county.startsWith(state)).map((county) => county.slice(2)).join()))
  const batches = Array.from({ length: Math.ceil(cells.length / MOST_CELLS) }, (_, i) => cells.slice(i * MOST_CELLS, (i + 1) * MOST_CELLS))
  return (await Promise.all(places.map(async (place) => {
    const found = await Promise.all(batches.map((batch) => countyOf(place, 'county', year, batch)))
    return Object.keys(found[0] ?? {}).map((county) => found.flatMap((batch) => batch[county]!))
  }))).flat()
}
/** The region around the place of a census area: the counties to ask for. */
export const regionAround = (geoid: string): readonly string[] => (geoid.startsWith(CONNECTICUT) ? [CONNECTICUT] : regionOf(geoid.slice(0, 5)))

/** Every area of a county, or of Connecticut. For the level of counties, `place` can be several with commas between them. */
function countyOf(place: string, level: Level | 'county', year: number, cells: readonly string[]): Promise<Rows> {
  const name = `acs:${year}:${level}:${place}:${cells.join()}`
  return asked.take(name, async () => {
    const kept = await readKept<Rows>(name)
    if (kept) return kept.value
    const [state, county] = [place.slice(0, 2), place.slice(2) || '*']
    const within = level === 'county' ? `for=county:${county}&in=state:${state}` : level === 'tract' ? `for=tract:*&in=state:${state}&in=county:${county}` : `for=block%20group:*&in=state:${state}&in=county:${county}&in=tract:*`
    const columns = cells.flatMap((cell) => [`${cell}E`, `${cell}M`])
    const table = await fetchJson(`https://api.census.gov/data/${year}/acs/acs5?get=${columns.join()}&${within}&key=${CENSUS_KEY}`, { timeoutMs: 45_000 }) as (string | null)[][]
    if (!Array.isArray(table)) throw new FetchError('badData', 'The survey did not return a table')
    const rows = Object.fromEntries(table.slice(1).map((row) => [level === 'county' ? row.slice(columns.length).join('') : matching(row.slice(columns.length).join('')), row.slice(0, columns.length).map((text, i) => {
      const value = Number(text ?? NaN)
      // Other large negative numbers stand for reasons there is no figure.
      return value >= 0 ? value : i % 2 && value === EXACT ? 0 : null
    })]))
    void keep(name, rows)
    return rows
  })
}
