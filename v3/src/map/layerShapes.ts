// Layers: shapes from files, under everything drawn. Each has a source of its own that is filled once.
import type { Geometry } from 'geojson'
import type { ExpressionSpecification, LayerSpecification, Map as LibreMap, Point } from 'maplibre-gl'
import { boundsOf, type LngLat } from '../engines/paths.ts'
import { leftOut } from '../feeds.ts'
import { knownData, layerData } from '../layerData.ts'
import { layerLook } from '../project/looks.ts'
import { isFeed, type FeedLayer } from '../project/routes.ts'
import type { ProjectStore } from '../project/store.ts'
import type { Id, Layer, Project, ShapesSource } from '../project/types.ts'
import { LAYERS } from './layers.ts'
import { draw, type Drawn } from './scene.ts'

const START = 'layer:'
const nameOf = (id: Id) => START + id
/** The lowest layer of what is drawn. Everything here goes under it. */
const ABOVE = LAYERS[0]!.id
const typeIs = (...types: string[]): ExpressionSpecification => ['in', ['geometry-type'], ['literal', types]]

const nothing = { routes: [] as string[], stops: [] as string[] }
/** Transit routes in their own colors, with stops once there is room for them. */
function paintingOfFeed(layer: FeedLayer, out: typeof nothing): LayerSpecification[] {
  const { color, opacity, width, size, dash } = layerLook(layer)
  const source = nameOf(layer.id)
  const visibility = layer.hidden ? 'none' as const : 'visible' as const
  const only = (kind: string, without: readonly string[]): ExpressionSpecification => ['all', ['==', ['get', 'kind'], kind], ['!', ['in', ['get', 'id'], ['literal', [...without]]]]]
  return [
    {
      id: `${source}:line`, type: 'line', source, filter: only('route', out.routes), layout: { visibility, 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['coalesce', ['get', 'color'], color], 'line-width': ['interpolate', ['linear'], ['zoom'], 9, width * 0.5, 13, width], 'line-opacity': opacity, 'line-dasharray': dash === 'dashed' ? [2.5, 1.8] : dash === 'dotted' ? [0.1, 2.2] : [1, 0] },
    },
    {
      id: `${source}:dot`, type: 'circle', source, minzoom: 12, filter: only('stop', out.stops), layout: { visibility },
      paint: { 'circle-color': '#ffffff', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, size * 0.2, 15, size / 2], 'circle-opacity': opacity, 'circle-stroke-color': '#4a5568', 'circle-stroke-opacity': opacity, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 15, 1.4] },
    },
  ]
}
/** How one layer is painted, bottom to top. `out` is what is left out of a feed. */
export function paintingOf(layer: Layer, out = nothing): LayerSpecification[] {
  if (isFeed(layer)) return paintingOfFeed(layer, out)
  const { color, opacity, fill, width, size, dash } = layerLook(layer)
  const { has } = layer.source as ShapesSource
  const source = nameOf(layer.id)
  const visibility = layer.hidden ? 'none' as const : 'visible' as const
  const all: (LayerSpecification | false)[] = [
    has.includes('polygon') && { id: `${source}:fill`, type: 'fill', source, filter: typeIs('Polygon', 'MultiPolygon'), layout: { visibility }, paint: { 'fill-color': color, 'fill-opacity': fill } },
    (has.includes('polygon') || has.includes('line')) && {
      id: `${source}:line`, type: 'line', source, filter: ['!', typeIs('Point', 'MultiPoint')], layout: { visibility, 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity, 'line-dasharray': dash === 'dashed' ? [2.5, 1.8] : dash === 'dotted' ? [0.5, 1.8] : [1, 0] },
    },
    has.includes('point') && {
      id: `${source}:dot`, type: 'circle', source, filter: typeIs('Point', 'MultiPoint'), layout: { visibility },
      paint: { 'circle-color': color, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, size * 0.2, 14, size / 2], 'circle-opacity': opacity, 'circle-stroke-color': '#ffffff', 'circle-stroke-opacity': opacity, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 0, 13, 1] },
    },
  ]
  return all.filter((one) => one !== false)
}

export function showLayers(map: LibreMap, store: ProjectStore): () => void {
  let last: Pick<Project, 'layers' | 'order' | 'transitRoutes'> | null = null
  let shown = new Map<Id, Layer>()
  /** What was last left out of each feed. */
  const without = new Map<Id, string>()
  const paint = (layer: Layer) => {
    if (!isFeed(layer)) return paintingOf(layer)
    const out = leftOut(store.get(), layer)
    without.set(layer.id, out.routes.join())
    return paintingOf(layer, out)
  }
  const paintedIds = (id: Id) => map.getLayersOrder().filter((name) => name.startsWith(`${nameOf(id)}:`))
  /** Changes only the paint: taking a layer out and in again would make it blink. */
  const repaint = (layer: Layer) => {
    for (const { id, layout, paint: colors, ...painted } of paint(layer)) {
      map.setLayoutProperty(id, 'visibility', layout!.visibility)
      if ('filter' in painted) map.setFilter(id, painted.filter)
      for (const [name, value] of Object.entries(colors!)) map.setPaintProperty(id, name as never, value as never)
    }
  }

  const add = async (layer: Layer) => {
    const data = await layerData(layer).catch(() => null)
    // It may have been deleted, or drawn already, while its file was read.
    if (!data || !shown.has(layer.id) || map.getSource(nameOf(layer.id))) return
    map.addSource(nameOf(layer.id), { type: 'geojson', data, generateId: true, tolerance: 0.2 })
    for (const painted of paint(shown.get(layer.id)!)) map.addLayer(painted, ABOVE)
    arrange()
  }
  /** Highest in the list on top. */
  const arrange = () => {
    for (const id of store.get().order.filter((one) => shown.has(one)).reverse()) for (const name of paintedIds(id)) map.moveLayer(name, ABOVE)
  }
  const update = () => {
    const project = store.get()
    const { layers, order, transitRoutes } = project
    if (last?.layers === layers && last.order === order && last.transitRoutes === transitRoutes) return
    const isMoved = last?.order !== order
    last = { layers, order, transitRoutes }
    const before = shown
    shown = new Map(Object.entries(layers))
    for (const id of before.keys()) {
      if (shown.has(id)) continue
      if (!map.getSource(nameOf(id))) continue
      for (const name of paintedIds(id)) map.removeLayer(name)
      map.removeSource(nameOf(id))
    }
    for (const layer of shown.values()) {
      // Another transit route may have taken the place of one of its own.
      const isSame = !isFeed(layer) || !without.has(layer.id) || without.get(layer.id) === leftOut(project, layer).routes.join()
      if (before.get(layer.id) === layer && isSame) continue
      if (map.getSource(nameOf(layer.id))) repaint(layer)
      else void add(layer)
    }
    if (isMoved) arrange()
  }
  update()
  return store.subscribe(update)
}

/** The highest layer's shape at a point, as its place in the file. */
export function pickShape(map: LibreMap, at: Point, reach: number): { id: Id; shape: number } | null {
  const layers = map.getLayersOrder().filter((name) => name.startsWith(START))
  if (!layers.length) return null
  const box: [[number, number], [number, number]] = [[at.x - reach, at.y - reach], [at.x + reach, at.y + reach]]
  const found = map.queryRenderedFeatures(at, { layers })[0] ?? map.queryRenderedFeatures(box, { layers: layers.filter((name) => !name.endsWith(':fill')) })[0]
  return found && typeof found.id === 'number' ? { id: found.source.slice(START.length), shape: found.id } : null
}

const placesIn = (geometry: Geometry | null): LngLat[] =>
  !geometry ? [] : geometry.type === 'GeometryCollection' ? geometry.geometries.flatMap(placesIn) : ((Array.isArray(geometry.coordinates[0]) ? geometry.coordinates.flat(geometry.type === 'MultiPolygon' ? 2 : geometry.type === 'Polygon' || geometry.type === 'MultiLineString' ? 1 : 0) : [geometry.coordinates]) as LngLat[])

/** The corners around a layer, or around some of its shapes. */
export async function layerBounds(layer: Layer, shapes: readonly number[]): Promise<[LngLat, LngLat] | null> {
  const features = (await layerData(layer).catch(() => null))?.features ?? []
  return boundsOf((shapes.length ? shapes.flatMap((shape) => features[shape] ?? []) : features).flatMap(({ geometry }) => placesIn(geometry)))
}

/** The halo around chosen shapes of a layer. */
export function shapeGlow(layer: Layer, shapes: readonly number[]): Drawn[] {
  const { width, size } = layerLook(layer)
  const features = knownData(layer)?.features ?? []
  return shapes.flatMap((shape) => (features[shape] ? [draw(`${layer.id}:${shape}`, layer.id, features[shape].geometry, { strong: true, width, size })] : []))
}
