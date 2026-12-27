// Sends the map only what changed. Items keep their identity while nothing about them changes, so a compare by identity is enough.
import type { GeoJSONSource, Map as LibreMap } from 'maplibre-gl'
import { SOURCES } from './layers.ts'
import type { Drawn, SourceName } from './scene.ts'

export function createSources(map: LibreMap) {
  const shown = Object.fromEntries(SOURCES.map((name) => [name, new Map<string, Drawn>()])) as Record<SourceName, Map<string, Drawn>>
  for (const name of SOURCES) map.addSource(name, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'key', tolerance: 0.2, ...(name === 'flow' && { lineMetrics: true }) })

  return function send(name: SourceName, items: readonly Drawn[]): void {
    const { add, remove, now } = changes(shown[name], items)
    if (!add.length && !remove.length) return
    shown[name] = now
    void (map.getSource(name) as GeoJSONSource).updateData({ add, remove })
  }
}

export function changes(before: ReadonlyMap<string, Drawn>, items: readonly Drawn[]) {
  const now = new Map(items.map((item) => [item.properties.key, item]))
  return {
    now,
    add: items.filter((item) => before.get(item.properties.key) !== item),
    remove: [...before.keys()].filter((key) => !now.has(key)),
  }
}
