// How things are drawn when nothing was chosen for them.
/** How much larger or smaller a text is than its size, at a zoom of the map. */
export const textScale = ({ atZoom }: Pick<Look, 'atZoom'>, zoom: number): number => (atZoom === undefined ? 1 : 2 ** (zoom - atZoom))

import type { ColorBy, Feature, Layer, Look, Project, TransitRoute } from './types.ts'

export type FullLook = Required<Omit<Look, 'dash' | 'atZoom'>> & Pick<Look, 'dash' | 'atZoom'>

const base = { opacity: 1, fill: 0.25, width: 3, size: 12, icon: 'dot' }
const line = { ...base, color: '#dd6b20' }
const DEFAULTS = {
  point: { ...base, color: '#2b6cb0' },
  /** A stop is a white dot with a ring in this color. */
  stop: { ...base, color: '#2d3748', size: 9 },
  line,
  route: line,
  polygon: { ...base, color: '#5a7fa8', width: 2 },
  text: { ...base, color: '#1a202c', size: 15 },
  transitRoute: { ...base, width: 4 },
  layer: { ...base, fill: 0.2, color: '#64748b', width: 1.5, size: 7 },
  /** Its color is for transit routes that come without one. */
  feed: { ...base, color: '#5b6472', width: 2.5, size: 6 },
} satisfies Record<string, Omit<FullLook, 'color'> & { color?: string }>

/** The study area has no fill unless it is given one, so the map inside it stays clear and clickable. */
export function featureLook(feature: Feature, isStudyArea = false): FullLook {
  const kind = feature.type === 'point' && feature.role ? feature.role : feature.type
  return { ...DEFAULTS[kind], ...(isStudyArea && { fill: 0 }), ...feature.look }
}
export const routeLook = (route: TransitRoute): FullLook => ({ ...DEFAULTS.transitRoute, ...route.look, color: route.color })
/** Classes are told apart by their fill, so it is stronger. */
export const layerLook = ({ look, source }: Pick<Layer, 'look' | 'source'>): FullLook & { by?: ColorBy } => ({ ...DEFAULTS[source.kind === 'feed' ? 'feed' : 'layer'], ...(look?.by && { fill: 0.65 }), ...look })

/** The colors in use, those used most first. */
export function colorsIn({ features, transitRoutes, layers }: Project): string[] {
  const uses = new Map<string, number>()
  const chosen = [...Object.values(transitRoutes).map(({ color }) => color), ...[...Object.values(features), ...Object.values(layers)].flatMap(({ look }) => look?.color ?? [])]
  for (const color of chosen) uses.set(color.toLowerCase(), (uses.get(color.toLowerCase()) ?? 0) + 1)
  return [...uses].sort(([, a], [, b]) => b - a).map(([color]) => color)
}
