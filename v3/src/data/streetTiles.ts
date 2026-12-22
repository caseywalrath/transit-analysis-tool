// Reads streets out of a map tile of Overture Maps, which publishes OpenStreetMap that way.
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import type { LngLat } from '../engines/paths.ts'
import type { Way } from '../engines/streets.ts'

export const TILE_ZOOM = 14
/** Steps across a tile. Every place in it is rounded to one, a foot or two. */
const STEPS = 4096
const ACROSS = 2 ** TILE_ZOOM

/** The part of a street that lies in one tile. */
export interface Piece extends Way {
  /** The street it was cut from. */
  of: string
}
interface Spot { x: number; y: number; /** How far along the whole street, from 0 to 1. */ at: number }
interface Part { between?: [number, number] | null }
interface Source extends Part { dataset: string; property?: string; record_id?: string }
interface AccessRule extends Part { access_type: string; when?: { mode?: string[]; heading?: string; during?: string; using?: string[]; recognized?: string[] } | null }
interface NameRule extends Part { variant: string; value: string; language?: string | null }

const WALKED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service', 'pedestrian', 'footway', 'path', 'steps', 'cycleway'])

export function piecesIn(bytes: Uint8Array, col: number, row: number): Piece[] {
  const { segment, connector } = new VectorTile(new PbfReader(bytes)).layers
  const corners = new Map<string, { x: number; y: number }>()
  for (let i = 0; i < (connector?.length ?? 0); i++) {
    const feature = connector!.feature(i)
    corners.set(String(feature.properties.id), feature.loadGeometry()[0]![0]!)
  }
  const place = ({ x, y }: Spot): LngLat => placeOf(col + x / STEPS, row + y / STEPS)
  const pieces: Piece[] = []
  for (let i = 0; i < (segment?.length ?? 0); i++) {
    const feature = segment!.feature(i)
    const { id, subtype, class: kind, subclass, connectors, sources, access_restrictions, names, '@name': name } = feature.properties
    if (subtype !== 'road' || !WALKED.has(String(kind))) continue
    // Others fill gaps in OpenStreetMap with streets of no known kind.
    const ways = list<Source>(sources).flatMap(({ dataset, property, record_id, between }) => {
      const way = dataset === 'OpenStreetMap' && !property && /^w(\d+)/.exec(record_id ?? '')
      return way ? [{ id: Number(way[1]), between }] : []
    })
    if (!ways.length) continue
    const foot = list<AccessRule>(access_restrictions).filter(({ when }) => when?.mode?.includes('foot') && !when.heading && !when.during && !when.using && !when.recognized)
    const called = names ? ((JSON.parse(String(names)) as { rules?: NameRule[] | null }).rules ?? []).filter(({ variant, language, between }) => variant === 'common' && !language && between) : []
    const cuts = [...ways, ...foot, ...called].flatMap(({ between }) => between ?? [])
    const meets = list<{ connector_id: string; at: number }>(connectors).flatMap(({ connector_id, at }) => (corners.has(connector_id) ? [{ ...corners.get(connector_id)!, at }] : []))

    for (const line of feature.loadGeometry()) {
      for (const inside of clip(measured(line, meets))) {
        for (const spots of cutAt(inside, cuts)) {
          const middle = (spots[0]!.at + spots.at(-1)!.at) / 2
          const rule = foot.findLast(covers(middle))
          const known = called.find(covers(middle))?.value ?? name
          pieces.push({
            id: (ways.find(covers(middle)) ?? ways[0]!).id, of: String(id),
            kind: `${String(kind)}${subclass === 'link' ? '_link' : ''}`,
            ...(rule && { foot: rule.access_type === 'denied' ? 'no' : 'yes' }),
            ...(known !== undefined && { name: String(known) }),
            path: spots.map(place),
          })
        }
      }
    }
  }
  return pieces
}

const list = <T>(text: unknown): T[] => (text ? JSON.parse(String(text)) as T[] : [])
const covers = (at: number) => ({ between }: Part): boolean => !between || (at >= between[0] && at <= between[1])

const placeOf = (col: number, row: number): LngLat => [(col / ACROSS) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / ACROSS))) * 180) / Math.PI]
const colOf = (lng: number) => ((lng + 180) / 360) * ACROSS
const rowOf = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * ACROSS
/** The tiles a box touches. */
export function tilesIn([west, south, east, north]: readonly [number, number, number, number]): { col: number; row: number }[] {
  const tiles: { col: number; row: number }[] = []
  for (let col = Math.floor(colOf(west)); col <= Math.floor(colOf(east)); col++) {
    for (let row = Math.floor(rowOf(north)); row <= Math.floor(rowOf(south)); row++) tiles.push({ col, row })
  }
  return tiles
}

/** How far a corner can be from the line through it, in steps. */
const NEAR = 2.5
/**
 * A line with a point at every corner, and how far along the whole street each point is. The tiles leave out points that
 * hardly bend a line, corners too, and without those streets would not meet.
 */
function measured(line: readonly { x: number; y: number }[], meets: readonly Spot[]): Spot[] {
  const spots: { x: number; y: number; at: number | null }[] = line.map(({ x, y }) => ({ x, y, at: null }))
  for (const { x, y, at } of meets) {
    const same = spots.find((spot) => spot.x === x && spot.y === y && spot.at === null)
    if (same) {
      same.at = at
      continue
    }
    let [best, after] = [NEAR, -1]
    for (let i = 1; i < spots.length; i++) {
      const away = awayFrom({ x, y }, spots[i - 1]!, spots[i]!)
      if (away < best) [best, after] = [away, i]
    }
    if (after > 0) spots.splice(after, 0, { x, y, at })
  }
  const along: number[] = [0]
  for (let i = 1; i < spots.length; i++) along.push(along[i - 1]! + Math.hypot(spots[i]!.x - spots[i - 1]!.x, spots[i]!.y - spots[i - 1]!.y))
  const known = spots.flatMap(({ at }, i) => (at === null ? [] : [i]))
  return spots.map(({ x, y, at }, i) => {
    if (at !== null) return { x, y, at }
    const next = known.findIndex((k) => k > i)
    // Past the last corner there is, as far again as between the two before it.
    const [a, b] = next < 0 ? known.slice(-2) : known.slice(Math.max(0, next - 1)).slice(0, 2)
    if (a === undefined) return { x, y, at: 0.5 }
    const [from, span] = [spots[a]!.at!, b === undefined ? 0 : along[b]! - along[a]!]
    return { x, y, at: span ? from + ((along[i]! - along[a]!) * (spots[b!]!.at! - from)) / span : from }
  })
}
function awayFrom({ x, y }: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - a.x - dx * t, y - a.y - dy * t)
}

const between = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, at: a.at + (b.at - a.at) * t })
/** The stretches of a line inside the tile. Tiles overlap a little. */
function clip(spots: readonly Spot[]): Spot[][] {
  const runs: Spot[][] = []
  for (let i = 1; i < spots.length; i++) {
    const [a, b] = [spots[i - 1]!, spots[i]!]
    let [from, to] = [0, 1]
    for (const axis of ['x', 'y'] as const) {
      const step = b[axis] - a[axis]
      if (!step) {
        if (a[axis] < 0 || a[axis] > STEPS) to = -1
        continue
      }
      const ends = [-a[axis] / step, (STEPS - a[axis]) / step]
      from = Math.max(from, Math.min(...ends))
      to = Math.min(to, Math.max(...ends))
    }
    if (from >= to) continue
    const [start, end] = [from ? between(a, b, from) : a, to < 1 ? between(a, b, to) : b]
    if (!from && runs.at(-1)?.at(-1) === a) runs.at(-1)!.push(end)
    else runs.push([start, end])
  }
  return runs
}

/** Cuts a line at places given by how far along the street they are. */
function cutAt(spots: readonly Spot[], cuts: readonly number[]): Spot[][] {
  const lines: Spot[][] = [[spots[0]!]]
  for (let i = 1; i < spots.length; i++) {
    const [a, b] = [spots[i - 1]!, spots[i]!]
    const here = [...new Set(cuts)].filter((cut) => (cut - a.at) * (cut - b.at) < 0).sort((one, two) => (one - two) * Math.sign(b.at - a.at))
    for (const cut of here) {
      const spot = between(a, b, (cut - a.at) / (b.at - a.at))
      lines.at(-1)!.push(spot)
      lines.push([spot])
    }
    lines.at(-1)!.push(b)
    if (i < spots.length - 1 && cuts.includes(b.at)) lines.push([b])
  }
  return lines
}

/** Streets go on into the next tile, where the rounding can have put them a step aside. This makes them meet. */
export function joinTiles(pieces: readonly Piece[]): Piece[] {
  const ends = new Map<string, LngLat[]>()
  const isCut = (value: number) => Math.abs(value - Math.round(value)) < 1e-6
  const met = ({ of }: Piece, at: LngLat): LngLat => {
    const [col, row] = [colOf(at[0]), rowOf(at[1])]
    if (!isCut(col) && !isCut(row)) return at
    const others = ends.get(of) ?? []
    ends.set(of, others)
    const same = others.find(([lng, lat]) => Math.hypot(colOf(lng) - col, rowOf(lat) - row) * STEPS < NEAR)
    if (!same) others.push(at)
    return same ?? at
  }
  return pieces.map((piece) => {
    const [start, end] = [met(piece, piece.path[0]!), met(piece, piece.path.at(-1)!)]
    return start === piece.path[0] && end === piece.path.at(-1) ? piece : { ...piece, path: [start, ...piece.path.slice(1, -1), end] }
  })
}
