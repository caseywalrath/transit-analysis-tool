import type { PointKind } from '../drawSettings.ts'

/** What a point can be, chosen before placing it and changed in its details. */
export const POINT_KINDS: { value: PointKind; label: string }[] = [
  { value: 'point', label: 'Point' },
  { value: 'stop', label: 'Stop' },
  { value: 'site', label: 'Site' },
]
