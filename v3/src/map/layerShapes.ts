// Layers: shapes from files, under everything drawn. Each has a source of its own that is filled once.
import type { Geometry } from 'geojson'
import type { ExpressionSpecification, LayerSpecification, Map as LibreMap, Point } from 'maplibre-gl'
import { matches, toExpression } from '../engines/gpkgFilter.ts'
import { boundsOf, type LngLat } from '../engines/paths.ts'
import { leftOut, openedFeed } from '../feeds.ts'
import { hiddenShapes, knownData, layerData } from '../layerData.ts'
import { classCount, classesBy, noDataOn } from '../project/colorBy.ts'
import { feedView, NETWORK_COLORS, type NetworkView } from '../project/mapInteraction.ts'
import { view, type Store } from '../view.ts'
import { layerLook } from '../project/looks.ts'
import { isFeed, type FeedLayer } from '../project/routes.ts'
import type { ProjectStore } from '../project/store.ts'
import type { ColorBy, Id, Layer, Project, ShapesSource } from '../project/types.ts'
import { LAYERS } from './layers.ts'
import { draw, type Drawn } from './scene.ts'

const START = 'layer:'
const nameOf = (id: Id) => START + id
/** The lowest layer of what is drawn. Everything here goes under it. */
const ABOVE = LAYERS[0]!.id
const typeIs = (...types: string[]): ExpressionSpecification => ['in', ['geometry-type'], ['literal', types]]

interface FeedPaint { routes: string[]; stops: string[]; color?: string | ExpressionSpecification }
const nothing: FeedPaint = { routes: [], stops: [] }

/** The membership filter also suppresses stops served only by routes outside the view. */
function feedPaint(project: Project, layer: FeedLayer, network: NetworkView): FeedPaint {
  const { hidden, colors, usual } = feedView(project, layer, openedFeed(layer)?.routes ?? [], network)
  // Replacements have already been accounted for by network.
  const out = leftOut({ transitRoutes: {} }, { ...layer, source: { ...layer.source, hiddenRouteIds: hidden } })
  if (network !== 'changes') return out
  let color: string | ExpressionSpecification = NETWORK_COLORS[usual]
  for (const name of ['both', 'existing', 'proposed'] as const) {
    if (colors[name].length) color = ['case', ['in', ['get', 'id'], ['literal', colors[name]]], NETWORK_COLORS[name], color]
  }
  return { ...out, color }
}
/** Transit routes in their own colors, with stops once there is room for them. */
function paintingOfFeed(layer: FeedLayer, out: typeof nothing): LayerSpecification[] {
  const { color, opacity, width, size, dash } = layerLook(layer)
  const source = nameOf(layer.id)
  const visibility = layer.hidden ? 'none' as const : 'visible' as const
  const only = (kind: string, without: readonly string[]): ExpressionSpecification => ['all', ['==', ['get', 'kind'], kind], ['!', ['in', ['get', 'id'], ['literal', [...without]]]]]
  return [
    {
      id: `${source}:line`, type: 'line', source, filter: only('route', out.routes), layout: { visibility, 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': out.color ?? ['coalesce', ['get', 'color'], color], 'line-width': ['interpolate', ['linear'], ['zoom'], 9, width * 0.5, 13, width], 'line-opacity': opacity, 'line-dasharray': dash === 'dashed' ? [2.5, 1.8] : dash === 'dotted' ? [0.1, 2.2] : [1, 0] },
    },
    {
      id: `${source}:dot`, type: 'circle', source, minzoom: 12, filter: only('stop', out.stops), layout: { visibility },
      paint: { 'circle-color': '#ffffff', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, size * 0.2, 15, size / 2], 'circle-opacity': opacity, 'circle-stroke-color': '#4a5568', 'circle-stroke-opacity': opacity, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 15, 1.4] },
    },
  ]
}
/** How much of its size a dot keeps from far away. Many would cover the map. */
const farSize = (count = Infinity) => (count > 2000 ? 0.4 : count > 300 ? 0.6 : 0.85)
/** The color of a shape by its value in the column. */
function colorRule(by: ColorBy, dark: boolean): ExpressionSpecification {
  const none = noDataOn(dark)
  const value: ExpressionSpecification = ['get', by.column]
  const colors = classesBy(by, dark).slice(0, classCount(by)).map(({ color }) => color)
  // An end belongs to the class below it, as in the classes of results.
  if (by.edges) return ['case', ['!=', ['typeof', value], 'number'], none, ...by.edges.slice(1, -1).flatMap((edge, i) => [['>', value, by.edges!.at(-2 - i)!], colors.at(-1 - i)!]), colors[0]!] as unknown as ExpressionSpecification
  return ['match', ['to-string', value], ...by.values!.flatMap((one, i) => [one, colors[i]!]), none] as unknown as ExpressionSpecification
}
/** How one layer is painted, bottom to top. `out` is what is left out of a feed, `dark` for a dark base map. */
export function paintingOf(layer: Layer, out = nothing, dark = false): LayerSpecification[] {
  if (isFeed(layer)) return paintingOfFeed(layer, out)
  const { color: plain, by, opacity, fill, width, size, dash } = layerLook(layer)
  const color = by ? colorRule(by, dark) : plain
  const chosen = toExpression(layer.filter)
  const hidden = hiddenShapes(layer)
  const more = [...(chosen ? [chosen as ExpressionSpecification] : []), ...(hidden.length ? [['!', ['in', ['id'], ['literal', hidden]]] as ExpressionSpecification] : [])]
  const only = (...rules: ExpressionSpecification[]): ExpressionSpecification => (more.length ? ['all', ...rules, ...more] : rules[0]!)
  const { has } = layer.source as ShapesSource
  const source = nameOf(layer.id)
  const visibility = layer.hidden ? 'none' as const : 'visible' as const
  const all: (LayerSpecification | false)[] = [
    has.includes('polygon') && { id: `${source}:fill`, type: 'fill', source, filter: only(typeIs('Polygon', 'MultiPolygon')), layout: { visibility }, paint: { 'fill-color': color, 'fill-opacity': fill } },
    (has.includes('polygon') || has.includes('line')) && {
      id: `${source}:line`, type: 'line', source, filter: only(['!', typeIs('Point', 'MultiPoint')]), layout: { visibility, 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity, 'line-dasharray': dash === 'dashed' ? [2.5, 1.8] : dash === 'dotted' ? [0.5, 1.8] : [1, 0] },
    },
    has.includes('point') && {
      id: `${source}:dot`, type: 'circle', source, filter: only(typeIs('Point', 'MultiPoint')), layout: { visibility },
      paint: { 'circle-color': color, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, (size / 2) * farSize(knownData(layer)?.features.length), 14, size / 2], 'circle-opacity': opacity, 'circle-stroke-color': '#ffffff', 'circle-stroke-opacity': opacity, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 0, 13, 1] },
    },
  ]
  return all.filter((one) => one !== false)
}

export function showLayers(map: LibreMap, store: ProjectStore, ground: Pick<Store<{ dark: boolean }>, 'get' | 'subscribe'>): () => void {
  let last: Pick<Project, 'layers' | 'order' | 'transitRoutes'> | null = null
  let shown = new Map<Id, Layer>()
  let network = view.get().network
  const paint = (layer: Layer) => paintingOf(layer, isFeed(layer) ? feedPaint(store.get(), layer, network) : nothing, ground.get().dark)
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
    const feedChanged = network !== view.get().network || last?.transitRoutes !== transitRoutes
    if (last?.layers === layers && last.order === order && !feedChanged) return
    network = view.get().network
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
      if (before.get(layer.id) === layer && !(feedChanged && isFeed(layer))) continue
      if (map.getSource(nameOf(layer.id))) repaint(layer)
      else void add(layer)
    }
    if (isMoved) arrange()
  }
  update()
  const stop = store.subscribe(update)
  const stopView = view.subscribe(() => { if (network !== view.get().network) update() })
  const stopGround = ground.subscribe(() => { for (const layer of shown.values()) if (layerLook(layer).by && map.getSource(nameOf(layer.id))) repaint(layer) })
  return () => { stop(); stopView(); stopGround() }
}

/** All shapes at a point, highest first. A tiled shape can appear more than once. */
export function pickShapes(map: LibreMap, at: Point, reach: number): { id: Id; shape: number }[] {
  const layers = map.getLayersOrder().filter((name) => name.startsWith(START))
  if (!layers.length) return []
  const box: [[number, number], [number, number]] = [[at.x - reach, at.y - reach], [at.x + reach, at.y + reach]]
  const exact = map.queryRenderedFeatures(at, { layers })
  const near = map.queryRenderedFeatures(box, { layers: layers.filter((name) => !name.endsWith(':fill')) })
  const seen = new Set<string>()
  return [...exact, ...near].flatMap(({ id, source }) => {
    const key = source + ':' + id
    if (typeof id !== 'number' || seen.has(key)) return []
    seen.add(key)
    return [{ id: source.slice(START.length), shape: id }]
  })
}

const placesIn = (geometry: Geometry | null): LngLat[] =>
  !geometry ? [] : geometry.type === 'GeometryCollection' ? geometry.geometries.flatMap(placesIn) : ((Array.isArray(geometry.coordinates[0]) ? geometry.coordinates.flat(geometry.type === 'MultiPolygon' ? 2 : geometry.type === 'Polygon' || geometry.type === 'MultiLineString' ? 1 : 0) : [geometry.coordinates]) as LngLat[])

/** The corners around a layer, or around some of its shapes. */
export async function layerBounds(layer: Layer, shapes: readonly number[]): Promise<[LngLat, LngLat] | null> {
  const features = (await layerData(layer).catch(() => null))?.features ?? []
  return boundsOf((shapes.length ? shapes.flatMap((shape) => features[shape] ?? []) : features).flatMap(({ geometry }) => placesIn(geometry)))
}

/** The halo around chosen shapes of a layer. */
export function shapeGlow(layer: Layer, shapes: readonly number[], project: Project, network: NetworkView): Drawn[] {
  const { width, size } = layerLook(layer)
  return shapesShown(layer, project, network, shapes).map(({ shape, geometry }) => draw(`${layer.id}:${shape}`, layer.id, geometry, { strong: true, width, size }))
}
/** Those of a layer that are on the map, or of only some of them. */
export function shapesShown(layer: Layer, project: Project, network: NetworkView, shapes?: readonly number[]): { shape: number; geometry: Geometry }[] {
  if (layer.hidden) return []
  let skipped: ReadonlySet<number | undefined> = new Set(hiddenShapes(layer))
  if (isFeed(layer)) {
    const feed = openedFeed(layer)
    const out = feedPaint(project, layer, network)
    if (!feed) return []
    skipped = new Set([...out.routes.map((id) => feed.routeAt.get(id)), ...out.stops.map((id) => feed.stopAt.get(id))])
  }
  const features = knownData(layer)?.features ?? []
  return (shapes ?? features.map((_, shape) => shape)).flatMap((shape) => (features[shape] && !skipped.has(shape) && matches(features[shape].properties, layer.filter) ? [{ shape, geometry: features[shape].geometry }] : []))
}
