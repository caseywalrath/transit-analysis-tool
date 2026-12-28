// What the Point, Line, Polygon and Measure tools make next, as last left in this browser. Chosen before drawing, so it is not part of the
// drawing in progress.
import type { Figure } from './engines/arcs.ts'
import { readValue, writeValue } from './storage.ts'
import { createStore } from './view.ts'

export type PointKind = 'point' | 'stop'
export const SHAPES = ['free', 'rectangle', 'square', 'hexagon', 'circle'] as const satisfies readonly ('free' | Figure)[]
export type PolygonShape = (typeof SHAPES)[number]
interface DrawSettings {
  /** Whether the next stretch of a line follows streets. */
  streets: boolean
  /** Whether a finished line becomes a transit route. */
  transit: boolean
  /** Whether a finished polygon becomes a microtransit zone. Not kept, since most polygons are something else. */
  zone: boolean
  point: PointKind
  shape: PolygonShape
  /** What the measuring tool shows lengths in. */
  unit: 'miles' | 'feet'
}
const savedKind = readValue('draw:point')

export const drawSettings = createStore<DrawSettings>({
  streets: readValue('draw:streets') !== 'no',
  transit: readValue('draw:transit') !== 'no',
  zone: false,
  point: savedKind === 'stop' ? 'stop' : 'point',
  shape: SHAPES.find((one) => one === readValue('draw:shape')) ?? 'free',
  unit: readValue('draw:unit') === 'feet' ? 'feet' : 'miles',
})
export function setDrawSettings(change: Partial<DrawSettings>): void {
  for (const [key, value] of Object.entries(change)) writeValue(`draw:${key}`, typeof value === 'string' ? value : value ? 'yes' : 'no')
  drawSettings.set(change)
}
