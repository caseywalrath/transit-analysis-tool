// Layers: shapes from files, under everything drawn. Each has a source of its own that is filled once.
import type { Geometry } from 'geojson'
import type { ExpressionSpecification, LayerSpecification, Map as LibreMap, Point } from 'maplibre-gl'
import { boundsOf, type LngLat } from '../engines/paths.ts'
import { knownData, layerData } from '../layerData.ts'
import { layerLook } from '../project/looks.ts'
import type { ProjectStore } from '../project/store.ts'
import type { Id, Layer, Project } from '../project/types.ts'
import { LAYERS } from './layers.ts'
import { draw, type Drawn } from './scene.ts'

const START = 'layer:'
const nameOf = (id: Id) => START + id
/** The lowest layer of what is drawn. Everything here goes under it. */
const ABOVE = LAYERS[0]!.id
const typeIs = (...types: string[]): ExpressionSpecification => ['in', ['geometry-type'], ['literal', types]]

/** How one layer is painted, bottom to top. */
export function paintingOf(layer: Layer): LayerSpecification[] {
  const { color, opacity, width, size, dash } = layerLook(layer)
  const { has } = layer.source
  const source = nameOf(layer.id)
  const visibility = layer.hidden ? 'none' as const : 'visible' as const
  const all: (LayerSpecification | false)[] = [
    has.includes('polygon') && { id: `${source}:fill`, type: 'fill', source, filter: typeIs('Polygon', 'MultiPolygon'), layout: { visibility }, paint: { 'fill-color': color, 'fill-opacity': opacity * 0.2 } },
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
  let last: Pick<Project, 'layers' | 'order'> | null = null
  let shown = new Map<Id, Layer>()
  const paintedIds = (id: Id) => map.getLayersOrder().filter((name) => name.startsWith(`${nameOf(id)}:`))
  /** Changes only the paint: taking a layer out and in again would make it blink. */
  const repaint = (layer: Layer) => {
    for (const { id, layout, paint } of paintingOf(layer)) {
      map.setLayoutProperty(id, 'visibility', layout!.visibility)
      for (const [name, value] of Object.entries(paint!)) map.setPaintProperty(id, name as never, value as never)
    }
  }

  const add = async (layer: Layer) => {
    const data = await layerData(layer).catch(() => null)
    // It may have been deleted, or drawn already, while its file was read.
    if (!data || !shown.has(layer.id) || map.getSource(nameOf(layer.id))) return
    map.addSource(nameOf(layer.id), { type: 'geojson', data, generateId: true, tolerance: 0.2 })
    for (const painted of paintingOf(shown.get(layer.id)!)) map.addLayer(painted, ABOVE)
    arrange()
  }
  /** Highest in the list on top. */
  const arrange = () => {
    for (const id of store.get().order.filter((one) => shown.has(one)).reverse()) for (const name of paintedIds(id)) map.moveLayer(name, ABOVE)
  }
  const update = () => {
    const { layers, order } = store.get()
    if (last?.layers === layers && last.order === order) return
    const isMoved = last?.order !== order
    last = { layers, order }
    const before = shown
    shown = new Map(Object.entries(layers))
    for (const id of before.keys()) {
      if (shown.has(id)) continue
      if (!map.getSource(nameOf(id))) continue
      for (const name of paintedIds(id)) map.removeLayer(name)
      map.removeSource(nameOf(id))
    }
    for (const layer of shown.values()) {
      if (before.get(layer.id) === layer) continue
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
