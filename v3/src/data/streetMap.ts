// Every street and path people can walk along, and those they cannot, from OpenStreetMap: as Overture Maps publishes it, or
// when that cannot be reached, from the Overpass servers.
import { boundsOf } from '../engines/paths.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import type { Way } from '../engines/streets.ts'
import { FetchError } from './fetchJson.ts'
import { askOverpass } from './overpass.ts'
import { askOvertureAgain, overtureStreets } from './overture.ts'
import { squareSource } from './squares.ts'
import { joinTiles, type Piece } from './streetTiles.ts'

const boxOf = ({ path }: Way) => boundsOf(path)!.flat() as [number, number, number, number]
/** Degrees across a map square, the unit that streets are loaded in. */
export const SQUARE = 0.02
const fromOverture = squareSource<Piece>({
  name: 'streetPieces', size: SQUARE, most: 3, days: 30,
  fetch: overtureStreets,
  boxOf,
  idOf: ({ of, path }) => `${of} ${path[0]!.join()} ${path.at(-1)!.join()}`,
})

const KINDS = 'motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|residential|unclassified|living_street|service|pedestrian|footway|path|steps|cycleway'
const fromOverpass = squareSource<Way>({
  name: 'streets', size: SQUARE, most: 3, days: 30,
  fetch: async ([west, south, east, north]) => (await askOverpass(`way[highway~"^(${KINDS})$"](${south},${west},${north},${east});out tags geom;`))
    .map(({ id, tags, path }) => ({ id, kind: tags.highway!, ...(tags.foot && { foot: tags.foot }), ...(tags.name && { name: tags.name }), path })),
  boxOf,
  idOf: ({ id }) => id,
})

let last: { pieces: readonly Piece[]; ways: readonly Way[] } | null = null
export type StreetSource = 'overture' | 'openStreetMap'
/** The ways in the map squares that some boxes touch. The same squares give the same list. All from one source: two would not meet. */
export async function waysNear(boxes: readonly Box[], pause: () => Promise<void>): Promise<{ ways: readonly Way[]; from: StreetSource }> {
  try {
    const pieces = await fromOverture(boxes, pause)
    if (last?.pieces !== pieces) last = { pieces, ways: joinTiles(pieces) }
    return { ways: last.ways, from: 'overture' }
  } catch (error) {
    if (!(error instanceof FetchError)) throw error
    try {
      return { ways: await fromOverpass(boxes, pause), from: 'openStreetMap' }
    } catch (failure) {
      // Neither works, so whichever comes back first is wanted.
      askOvertureAgain()
      throw failure
    }
  }
}
