// Every street and path people can walk along, and those they cannot, from OpenStreetMap.
import { boundsOf } from '../engines/paths.ts'
import type { Way } from '../engines/streets.ts'
import { askOverpass } from './overpass.ts'
import { squareSource } from './squares.ts'

const KINDS = 'motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|residential|unclassified|living_street|service|pedestrian|footway|path|steps|cycleway'

/** The ways in the map squares that some boxes touch. */
export const waysNear = squareSource<Way>({
  name: 'streets', size: 0.02, most: 3, days: 30,
  fetch: async ([west, south, east, north]) => (await askOverpass(`way[highway~"^(${KINDS})$"](${south},${west},${north},${east});out tags geom;`))
    .map(({ id, tags, path }) => ({ id, kind: tags.highway!, ...(tags.foot && { foot: tags.foot }), ...(tags.name && { name: tags.name }), path })),
  boxOf: ({ path }) => boundsOf(path)!.flat() as [number, number, number, number],
  idOf: ({ id }) => id,
})
