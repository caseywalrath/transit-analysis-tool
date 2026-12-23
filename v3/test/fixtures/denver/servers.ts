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
  surveys: Record<'blockGroup' | 'tract', Survey>
  jobs: Record<string, number>
}
/** Five transit routes with 94 stops, three points, a line and a study area. */
export function denver(): Project {
  const project = readSession(JSON.parse(read('session.json').toString()), 'Denver')
  const area = Object.values(project.features).find(({ type }) => type === 'polygon')!
  return { ...project, study: { ...project.study, areaId: area.id } }
}
export const JOBS = gzipSync(['w_geocode,C000,CE01,CE02,CE03', ...Object.entries(census.jobs).map(([block, jobs]) => `${block},${jobs},0,0,${jobs}`)].join('\n'))

const boxes = new Map([...census.blockGroups.features, ...census.tracts.features].map((shape) => {
  const at = shape.geometry.coordinates.flat(3) as number[]
  const [lngs, lats] = [at.filter((_, i) => i % 2 === 0), at.filter((_, i) => i % 2)]
  return [shape, [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]]
}))
/** What a server answers, or null for an address none of them has. */
export function answerTo({ href, searchParams }: URL): unknown {
  const layer = /Tracts_Blocks\/MapServer\/(\d+)\/query/.exec(href)?.[1]
  if (layer) {
    const [west, south, east, north] = searchParams.get('geometry')!.split(',').map(Number) as [number, number, number, number]
    if (layer === '2') return { features: census.blocks.features.filter(({ attributes: { INTPTLAT, INTPTLON } }) => Number(INTPTLON) >= west && Number(INTPTLON) <= east && Number(INTPTLAT) >= south && Number(INTPTLAT) <= north) }
    return { type: 'FeatureCollection', features: census[layer === '11' ? 'blockGroups' : 'tracts'].features.filter((shape) => { const box = boxes.get(shape)!; return box[0]! <= east && box[2]! >= west && box[1]! <= north && box[3]! >= south }) }
  }
  if (href.includes('/acs/acs5')) {
    const level = searchParams.get('for') === 'tract:*' ? 'tract' : 'blockGroup'
    const county = /state:(\d+)&in=county:(\d+)/.exec(href)!.slice(1).join('')
    const { cells, rows } = census.surveys[level]
    const wanted = searchParams.get('get')!.split(',')
    const places = wanted.map((name) => cells.indexOf(name.slice(0, -1)) * 2 + (name.endsWith('M') ? 1 : 0))
    return [wanted, ...Object.entries(rows).filter(([geoid]) => geoid.startsWith(county)).map(([geoid, row]) =>
      [...places.map((at) => (row[at] === undefined ? null : String(row[at]))), geoid.slice(0, 2), geoid.slice(2, 5), geoid.slice(5, 11), ...(level === 'tract' ? [] : [geoid.slice(11)])])]
  }
  return href.endsWith('/data/jobs/years.json') ? { '08': 2023 } : null
}
