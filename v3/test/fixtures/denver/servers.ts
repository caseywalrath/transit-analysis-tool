// Stands in for the Census Bureau's servers and this site's jobs data, for the Denver reference project.
import { readFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { readSession } from '../../../src/project/readSession.ts'
import type { Project } from '../../../src/project/types.ts'

type Shape = { properties: { GEOID: string }; geometry: { coordinates: number[][][] | number[][][][] } }
interface Survey { cells: string[]; rows: Record<string, (number | null)[]> }
const read = (name: string) => readFileSync(new URL(name, import.meta.url))
const census = JSON.parse(gunzipSync(read('census.json.gz')).toString()) as {
  blockGroups: { features: Shape[] }; tracts: { features: Shape[] }; blocks: { features: { attributes: { GEOID: string; INTPTLAT: string; INTPTLON: string } }[] }
  surveys: Record<'blockGroup' | 'tract' | 'county', Survey>
  /** The columns of the jobs file, and their values for each block. */
  jobsHeader: string[]
  jobs: Record<string, number[]>
}
/** Five transit routes with 94 stops, three points, a line and a study area. */
export function denver(): Project {
  const project = readSession(JSON.parse(read('session.json').toString()), 'Denver')
  const area = Object.values(project.features).find(({ type }) => type === 'polygon')!
  return { ...project, study: { ...project.study, areaId: area.id } }
}
export const JOBS = gzipSync([['w_geocode', ...census.jobsHeader], ...Object.entries(census.jobs).map(([block, jobs]) => [block, ...jobs])].join('\n'))

const boxes = new Map([...census.blockGroups.features, ...census.tracts.features].map((shape) => {
  const at = shape.geometry.coordinates.flat(3) as number[]
  const [lngs, lats] = [at.filter((_, i) => i % 2 === 0), at.filter((_, i) => i % 2)]
  return [shape, [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]]
}))
/** What a server answers, or null for an address none of them has. */
export function answerTo({ href, searchParams }: URL): unknown {
  const layer = /Tracts_Blocks\/MapServer\/(\d+)\/query/.exec(href)?.[1]
  if (layer) {
    const ids = /GEOID IN \((.*)\)/.exec(searchParams.get('where') ?? '')?.[1]?.replaceAll("'", '').split(',')
    if (ids) return { type: 'FeatureCollection', features: census[layer === '11' ? 'blockGroups' : 'tracts'].features.filter(({ properties }) => ids.includes(properties.GEOID)) }
    const [west, south, east, north] = searchParams.get('geometry')!.split(',').map(Number) as [number, number, number, number]
    if (layer === '2') return { features: census.blocks.features.filter(({ attributes: { INTPTLAT, INTPTLON } }) => Number(INTPTLON) >= west && Number(INTPTLON) <= east && Number(INTPTLAT) >= south && Number(INTPTLAT) <= north) }
    return { type: 'FeatureCollection', features: census[layer === '11' ? 'blockGroups' : 'tracts'].features.filter((shape) => { const box = boxes.get(shape)!; return box[0]! <= east && box[2]! >= west && box[1]! <= north && box[3]! >= south }) }
  }
  if (href.includes('/acs/acs5')) {
    const which = searchParams.get('for')!
    const level = which.startsWith('county:') ? 'county' : which === 'tract:*' ? 'tract' : 'blockGroup'
    const [state, some] = level === 'county' ? [searchParams.get('in')!.replace('state:', ''), which.replace('county:', '')] : /state:(\d+)&in=county:(\d+)/.exec(href)!.slice(1)
    const counties = some!.split(',').map((one) => state! + one)
    const { cells, rows } = census.surveys[level]
    const wanted = searchParams.get('get')!.split(',')
    const places = wanted.map((name) => cells.indexOf(name.slice(0, -1)) * 2 + (name.endsWith('M') ? 1 : 0))
    return [wanted, ...Object.entries(rows).filter(([geoid]) => counties.includes(geoid.slice(0, 5))).map(([geoid, row]) =>
      [...places.map((at) => (row[at] === undefined ? null : String(row[at]))), geoid.slice(0, 2), geoid.slice(2, 5), ...(level === 'county' ? [] : [geoid.slice(5, 11)]), ...(level === 'blockGroup' ? [geoid.slice(11)] : [])])]
  }
  return href.endsWith('/data/jobs/years.json') ? { '08': 2023 } : null
}
/** The tracts with the most blocks in the middle of the project. */
export const tractIds = (): string[] => {
  const blocks = new Map<string, number>()
  for (const { attributes: { GEOID } } of census.blocks.features) blocks.set(GEOID.slice(0, 11), (blocks.get(GEOID.slice(0, 11)) ?? 0) + 1)
  return census.tracts.features.map(({ properties }) => properties.GEOID).filter((id) => (blocks.get(id) ?? 0) > 20).sort((a, b) => blocks.get(b)! - blocks.get(a)!)
}
