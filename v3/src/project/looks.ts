// How things are drawn when nothing was chosen for them.
import type { Feature, Layer, Look, TransitRoute } from './types.ts'

export type FullLook = Required<Omit<Look, 'dash'>> & Pick<Look, 'dash'>

const base = { opacity: 1, width: 3, size: 12, icon: 'dot' }
const DEFAULTS = {
  point: { ...base, color: '#2b6cb0' },
  /** A stop is a white dot with a ring in this color. */
  stop: { ...base, color: '#2d3748', size: 9 },
  site: { ...base, color: '#b83280', size: 14 },
  line: { ...base, color: '#dd6b20' },
  route: { ...base, color: '#319795' },
  /** The color fills at a quarter strength and outlines at full. */
  polygon: { ...base, color: '#5a7fa8', width: 2 },
  text: { ...base, color: '#1a202c', size: 15 },
  transitRoute: { ...base, width: 4 },
  layer: { ...base, color: '#64748b', width: 1.5, size: 7 },
} satisfies Record<string, Omit<FullLook, 'color'> & { color?: string }>

export function featureLook(feature: Feature): FullLook {
  const kind = feature.type === 'point' && feature.role ? feature.role : feature.type
  return { ...DEFAULTS[kind], ...feature.look }
}
export const routeLook = (route: TransitRoute): FullLook => ({ ...DEFAULTS.transitRoute, ...route.look, color: route.color })
export const layerLook = ({ look }: Pick<Layer, 'look'>): FullLook => ({ ...DEFAULTS.layer, ...look })
