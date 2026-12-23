// A small map of each of some transit routes, alone with its stops. Drawn by a map of its own out of sight, so that the one on screen stays where it is.
import { AttributionControl, Map as LibreMap, ScaleControl, type GeoJSONSource, type LngLatBoundsLike, type SymbolLayerSpecification } from 'maplibre-gl'
import { baseMapFor } from '../baseMaps.ts'
import { boundsOf, distMi, nearestOnSegment } from '../engines/paths.ts'
import type { LngLat } from '../project/types.ts'
import { view, type MapCommand, type RouteAlone } from '../view.ts'
import { LAYERS } from './layers.ts'
import { settled, takePicture } from './picture.ts'

/** As wide as a page between its margins, in pixels. */
export const SHEET = { width: 720, height: 380 }
/** Names stand beside the stops, so there is more room to the sides. */
const EDGE = { top: 44, bottom: 44, left: 130, right: 130 }
/** How far from a stop its name is, in letters' heights. */
const AWAY = 0.8
const SHOWN = ['route-casing', 'line', 'stop']
/** The names of stops, where there is room for them: above or below a street that runs across, and beside one that runs up. */
const NAMES: SymbolLayerSpecification = {
  id: 'stop-name', type: 'symbol', source: 'points', filter: ['!=', ['get', 'name'], ''],
  layout: { 'text-field': ['get', 'name'], 'text-font': ['Inter'], 'text-size': 10, 'text-variable-anchor-offset': ['case', ['get', 'isAcross'], ['literal', ['bottom', [0, -AWAY], 'top', [0, AWAY]]], ['literal', ['left', [AWAY, 0], 'right', [-AWAY, 0]]]] as never, 'text-justify': 'auto', 'text-max-width': 12, 'text-padding': 4, 'symbol-sort-key': ['get', 'sort'] },
  paint: { 'text-color': '#1a202c', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
}

export async function drawRouteMaps({ routes, signal, give }: Extract<MapCommand, { do: 'routeMaps' }>): Promise<void> {
  const holder = document.createElement('div')
  holder.className = 'map'
  // On paper whatever the theme.
  holder.style.cssText = `position:fixed;inset:0 auto auto -10000px;width:${SHEET.width}px;height:${SHEET.height}px;color-scheme:light;background:var(--surface)`
  document.body.append(holder)
  const base = baseMapFor(view.get().baseMap, 'light')
  const empty = { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } }
  let map: LibreMap | null = null
  try {
    map = new LibreMap({
      container: holder, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: (TESTING && window.mapPixelRatio) || 1,
      style: {
        version: 8,
        sources: { base: { type: 'raster', tiles: base.tiles, tileSize: 256, maxzoom: base.maxZoom, attribution: base.attribution }, lines: empty, points: empty },
        layers: [{ id: 'base', type: 'raster', source: 'base' }, ...LAYERS.filter(({ id }) => SHOWN.includes(id)), NAMES],
      },
    })
    // Without a listener the library prints every failed tile.
    map.on('error', () => {})
    map.addControl(new AttributionControl({ compact: true }), 'bottom-left')
    map.addControl(new ScaleControl({ maxWidth: 120, unit: 'imperial' }), 'bottom-left')
    await settled(map)
    for (const [at, route] of routes.entries()) {
      if (signal.aborted) return
      const bounds = boundsOf(route.paths.flat())
      if (bounds) map.fitBounds(bounds as LngLatBoundsLike, { padding: EDGE, maxZoom: 15, animate: false })
      ;(map.getSource('lines') as GeoJSONSource).setData({ type: 'FeatureCollection', features: route.paths.map((path) => ({ type: 'Feature', properties: { kind: 'transitRoute', color: route.color, width: 4, opacity: 1, dash: 'solid', sort: 0 }, geometry: { type: 'LineString', coordinates: path as LngLat[] } })) })
      ;(map.getSource('points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: namedOnce(route).map(({ at: place, name, sort, isAcross }) => ({ type: 'Feature', properties: { kind: 'stop', color: route.color, size: 8, opacity: 1, name, sort, isAcross }, geometry: { type: 'Point', coordinates: place } })) })
      await settled(map)
      const picture = await takePicture(map, { look: holder })
      if (!signal.aborted) give(at, picture)
    }
  } catch {
    // Also when the browser has no room for another map.
    give(0, null)
  } finally {
    map?.remove()
    holder.remove()
  }
}

/** The stops of both directions often share a name, which is written once. Those where the transit route ends come first. */
function namedOnce({ paths, stops }: RouteAlone): { at: LngLat; name: string; sort: number; isAcross: boolean }[] {
  const ends = new Set(paths.slice(0, 1).flatMap((path) => [path[0], path.at(-1)]).flatMap((end) => {
    if (!end || !stops.length) return []
    return [stops.reduce((best, one) => (distMi(end, one.at) < distMi(end, best.at) ? one : best)).name]
  }))
  const written = new Set<string>()
  return stops.map(({ at, name }) => {
    const isNew = !written.has(name)
    written.add(name)
    return { at, name: isNew ? name : '', sort: ends.has(name) ? 0 : 1, isAcross: isAcrossAt(paths, at) }
  })
}
/** Steeper than this, a name above or below a stop would lie on the path. */
const FLAT = 1.5
/** Whether the path runs to the side where it is closest to a stop. */
function isAcrossAt(paths: RouteAlone['paths'], at: LngLat): boolean {
  let [least, is] = [Infinity, true]
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!]
      const { distFt } = nearestOnSegment(at, a, b)
      if (distFt >= least) continue
      least = distFt
      is = Math.abs(b[0] - a[0]) * Math.cos((at[1] * Math.PI) / 180) >= FLAT * Math.abs(b[1] - a[1])
    }
  }
  return is
}
