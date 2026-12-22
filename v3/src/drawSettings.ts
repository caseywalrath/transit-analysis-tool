// What the Line and Point tools make next, as last left in this browser. Chosen before drawing, so it is not part of the
// drawing in progress.
import { readValue, writeValue } from './storage.ts'
import { createStore } from './view.ts'

export type PointKind = 'point' | 'stop' | 'site'
interface DrawSettings {
  /** Whether the next stretch of a line follows streets. */
  streets: boolean
  /** Whether a finished line becomes a transit route. */
  transit: boolean
  point: PointKind
}
const savedKind = readValue('draw:point')

export const drawSettings = createStore<DrawSettings>({
  streets: readValue('draw:streets') !== 'no',
  transit: readValue('draw:transit') !== 'no',
  point: savedKind === 'stop' || savedKind === 'site' ? savedKind : 'point',
})
export function setDrawSettings(change: Partial<DrawSettings>): void {
  for (const [key, value] of Object.entries(change)) writeValue(`draw:${key}`, typeof value === 'string' ? value : value ? 'yes' : 'no')
  drawSettings.set(change)
}
