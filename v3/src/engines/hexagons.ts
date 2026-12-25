// A fixed grid of hexagons, all of one size, so that areas of a map can be compared by how much is in each.
import { MI_PER_DEG, type LngLat } from './paths.ts'

/** Large enough that a census area's rates mean something in one, and about a half-mile walk across. */
export const HEXAGON_SQ_MI = 0.3
export const HEXAGON_ACRES = HEXAGON_SQ_MI * 640
/** Of a side, which is also from the middle to a corner. */
const sideOf = (acres = HEXAGON_ACRES) => Math.sqrt((2 * (acres / 640)) / (3 * Math.sqrt(3)))
const ROOT = Math.sqrt(3)
/** Columns and rows are counted from the middle of the grid, which this puts in the middle of what a number can say. */
const MOST = 4096

/** The place that a grid is flat around: the nearest whole degrees, so that maps of one region share a grid. */
export const gridAround = ([lng, lat]: LngLat): LngLat => [Math.round(lng), Math.round(lat)]
const wide = ([, lat]: LngLat) => MI_PER_DEG * Math.cos((lat * Math.PI) / 180)

/** The hexagon that holds a place, by a number that is the same for every map with this grid. */
export function hexagonAt(grid: LngLat, [lng, lat]: LngLat, acres?: number): number {
  const side = sideOf(acres)
  const [x, y] = [(lng - grid[0]) * wide(grid), (lat - grid[1]) * MI_PER_DEG]
  const [q, r] = [(x * ROOT - y) / (3 * side), (2 * y) / (3 * side)]
  // Rounded in three directions at once. The one that moved farthest follows from the others.
  let [column, row] = [Math.round(q), Math.round(r)]
  const third = Math.round(-q - r)
  const [dq, dr, ds] = [Math.abs(column - q), Math.abs(row - r), Math.abs(third + q + r)]
  if (dq > dr && dq > ds) column = -row - third
  else if (dr > ds) row = -column - third
  return (column + MOST / 2) * MOST + row + MOST / 2
}
const middleIn = (hexagon: number, acres?: number): [number, number] => {
  const side = sideOf(acres)
  const [column, row] = [Math.floor(hexagon / MOST) - MOST / 2, (hexagon % MOST) - MOST / 2]
  return [side * ROOT * (column + row / 2), side * 1.5 * row]
}
const placed = (grid: LngLat, x: number, y: number): LngLat => [grid[0] + x / wide(grid), grid[1] + y / MI_PER_DEG]
export const middleOf = (grid: LngLat, hexagon: number, acres?: number): LngLat => placed(grid, ...middleIn(hexagon, acres))
/** Its corners, as a closed ring. */
export function ringOf(grid: LngLat, hexagon: number, acres?: number): LngLat[] {
  const side = sideOf(acres)
  const [x, y] = middleIn(hexagon, acres)
  const corners = Array.from({ length: 6 }, (_, i) => { const angle = ((60 * i + 30) * Math.PI) / 180; return placed(grid, x + side * Math.cos(angle), y + side * Math.sin(angle)) })
  return [...corners, corners[0]!]
}
