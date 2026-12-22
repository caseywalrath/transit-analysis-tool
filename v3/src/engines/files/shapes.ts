// What every map file holds, whatever its format. Readers produce it and writers take it.
import type { LngLat } from '../paths.ts'

export type FieldValue = string | number | boolean
export type Geometry =
  | { type: 'point'; at: LngLat }
  | { type: 'line'; path: LngLat[] }
  /** One or more areas. Each is its outer ring, then any holes. Rings end where they start. */
  | { type: 'polygon'; parts: LngLat[][][] }

export interface FileShape {
  geometry: Geometry
  name?: string
  /** As #rrggbb. */
  color?: string
  /** Everything else known about it. Empty values are left out. */
  fields: Record<string, FieldValue>
}
export interface FileShapes {
  shapes: FileShape[]
  /** How many rows or shapes had no usable place. */
  skipped: number
}

export type FileProblem = 'unreadable' | 'projection' | 'empty'
export class FileError extends Error {
  problem: FileProblem
  constructor(problem: FileProblem, detail = '') {
    super(`Cannot read file: ${problem} ${detail}`.trim())
    this.name = 'FileError'
    this.problem = problem
  }
}
