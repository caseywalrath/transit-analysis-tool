// Where the residents and jobs of a future year are: the change in each zone of a forecast, shared among the census blocks
// inside it. Runs in the worker.
import type { FeatureCollection } from 'geojson'
import { changeIn, spread, type Growth } from '../engines/forecast.ts'
import type { FieldValue } from '../engines/files/shapes.ts'
import { distMi, type LngLat } from '../engines/paths.ts'
import { blocksInside, type Block, type Figure } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { Id } from '../project/types.ts'
import { openDatabase } from '../storage.ts'
import { CannotAnswer } from './answering.ts'
import { areasNear, blocksNear, partsOf, residentsOf, type Shape } from './census.ts'
import { jobsByBlock } from './jobs.ts'
import { boxOf, meets } from './squares.ts'

interface Zone { parts: LngLat[][][]; box: Box; fields: Record<string, FieldValue | null> }
/** What some census blocks gain, by their ids. */
export type GrowthIn = ReadonlyMap<string, Growth>
/** Map squares of 0.05 degrees. */
const MOST = 700

const files = openDatabase('files', ['files'])
let opened: { fileId: Id; zones: Promise<Zone[]> } | null = null
async function read(fileId: Id): Promise<Zone[]> {
  const file = await files.get<Blob | ArrayBuffer>('files', fileId)
  if (!file) throw new CannotAnswer('forecast')
  const { features } = JSON.parse(await new Blob([file]).text()) as FeatureCollection
  return features.flatMap(({ geometry, properties }): Zone[] => {
    if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') return []
    const parts = partsOf({ geometry, properties: {} } as Shape)
    return parts.length ? [{ parts, box: boxOf(parts.flatMap(([outer]) => outer!)), fields: properties ?? {} }] : []
  })
}
/** Those worked out, by the place of the zone in the file. */
let known: { key: string; zones: Map<number, [string, Growth][]> } | null = null

/** The change in every block of the zones that reach into some boxes. Null for today. */
export async function growthNear(boxes: readonly Box[], { level, year, future }: CensusAsked, pause: () => Promise<void>): Promise<GrowthIn | null> {
  if (!future) return null
  if (opened?.fileId !== future.fileId) opened = { fileId: future.fileId, zones: read(future.fileId) }
  const zones = await opened.zones.catch((error: unknown) => { opened = null; throw error })
  const key = JSON.stringify([future, level, year])
  if (known?.key !== key) known = { key, zones: new Map() }
  const done = known.zones
  const near = zones.flatMap((zone, i) => (boxes.some((box) => meets(zone.box, box)) ? [i] : []))
  const left = near.filter((i) => !done.has(i))
  if (left.length) {
    const around = left.map((i) => zones[i]!.box)
    if (squaresForBoxes(around, 0.05).length > MOST) throw new CannotAnswer('tooLarge')
    const [areas, blocks] = await Promise.all([areasNear[level](around, pause), blocksNear(around, pause)])
    const [lived, worked] = await Promise.all([
      residentsOf(areas.map(({ geoid }) => geoid), level, year),
      future.columns.to.jobs ? jobsByBlock(blocks.map(({ geoid }) => geoid)) : null,
    ])
    await pause()
    const totals = new Map(areas.map(({ geoid, pop }) => [geoid, pop]))
    const length = areas[0]?.geoid.length ?? 0
    const today = ({ geoid, pop }: Block) => {
      const area = geoid.slice(0, length)
      return { residents: totals.get(area) ? (lived.get(area)?.value ?? 0) * (pop / totals.get(area)!) : 0, jobs: worked?.get(geoid) ?? 0 }
    }
    for (const i of left) {
      await pause()
      const { parts, fields } = zones[i]!
      const change = changeIn(fields, future.columns)
      const own = change.residents || change.jobs ? blocksIn(parts, blocks) : []
      const shares = spread(change, own.map(today))
      done.set(i, own.map(({ geoid }, at) => [geoid, shares[at]!]))
    }
  }
  const found = new Map<string, Growth>()
  // Zones that overlap both count.
  for (const [geoid, one] of near.flatMap((i) => done.get(i)!)) {
    const before = found.get(geoid)
    found.set(geoid, before ? { residents: before.residents + one.residents, jobs: before.jobs + one.jobs, heldResidents: before.heldResidents + one.heldResidents, heldJobs: before.heldJobs + one.heldJobs } : one)
  }
  return found
}
/** The blocks inside a zone. One too small to have any has the closest. */
function blocksIn(parts: Zone['parts'], blocks: readonly Block[]): readonly Block[] {
  const inside = blocksInside(parts, blocks)
  if (inside.length || !blocks.length) return inside
  const outer = parts[0]![0]!
  const middle: LngLat = [outer.reduce((sum, [lng]) => sum + lng, 0) / outer.length, outer.reduce((sum, [, lat]) => sum + lat, 0) / outer.length]
  return [blocks.reduce((best, one) => (distMi(one.at, middle) < distMi(best.at, middle) ? one : best))]
}

/** A figure with what some blocks gain. A forecast has no margin of error. */
export function grown(figure: Figure, of: 'residents' | 'jobs', blocks: readonly Block[], growth: GrowthIn | null): Figure {
  if (!growth || figure.value === null) return figure
  const { margin: _, ...rest } = figure
  const held = growthOf(blocks, growth, of === 'jobs' ? 'heldJobs' : 'heldResidents')
  return { ...rest, value: Math.max(0, figure.value + growthOf(blocks, growth, of)), ...(held >= 1 && { held }) }
}
export const growthOf = (blocks: readonly Pick<Block, 'geoid'>[], growth: GrowthIn | null, of: keyof Growth): number => (growth ? blocks.reduce((sum, { geoid }) => sum + (growth.get(geoid)?.[of] ?? 0), 0) : 0)
