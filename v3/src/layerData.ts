// The shapes of layers, read from the browser's files once and shared by the map, the table and exports.
import type { FeatureCollection } from 'geojson'
import { openedFeed, readFeed } from './feeds.ts'
import type { Id, Layer } from './project/types.ts'
import { library } from './session.ts'
import { createStore } from './view.ts'

const read = new Map<Id, Promise<FeatureCollection | null>>()
/** What was read, for asking without waiting. */
const known = new Map<Id, FeatureCollection | null>()
/** Changes when another file was read. */
export const reads = createStore({ count: 0 })

/** Null when the file is not in this browser. A file never changes, so it is read once; a missing one may still come with a project file. */
export function layerData({ source: { fileId, kind } }: Pick<Layer, 'source'>): Promise<FeatureCollection | null> {
  if (kind === 'feed') return readFeed(fileId).then((feed) => feed && feed.shapes)
  let reading = read.get(fileId)
  if (!reading) {
    reading = library.readFile(fileId).then(async (file) => {
      const data = file && JSON.parse(await new Blob([file]).text()) as FeatureCollection
      known.set(fileId, data)
      reads.set({ count: reads.get().count + 1 })
      if (!data) read.delete(fileId)
      return data
    })
    read.set(fileId, reading)
    // Storage can fail for a moment, so the next one to ask tries again.
    reading.catch(() => read.delete(fileId))
  }
  return reading
}
/** Lets go of all files but these. Another one that is asked for again is read again. */
export function releaseData(used: ReadonlySet<Id>): void {
  // One that is still being read may be for a layer that is on its way.
  for (const id of [...known.keys()]) if (!used.has(id)) { known.delete(id); read.delete(id) }
}
export function knownData(layer: Pick<Layer, 'source'>): FeatureCollection | null | undefined {
  if (layer.source.kind === 'shapes') return known.get(layer.source.fileId)
  const feed = openedFeed(layer)
  return feed && feed.shapes
}

/** The named things of a layer from OpenStreetMap. Where several have one name, the address says which. */
export interface NamedPlace { name: string; shapes: number[]; isLine: boolean }
const named = new WeakMap<FeatureCollection, NamedPlace[]>()
export function namedPlaces(layer: Pick<Layer, 'source'>): NamedPlace[] | null {
  const { source } = layer
  const data = source.kind === 'shapes' && source.from ? knownData(layer) : null
  if (!data) return null
  let all = named.get(data)
  if (all) return all
  const text = (shape: number, key: string) => { const value = data.features[shape]!.properties?.[key]; return typeof value === 'string' ? value.trim() : '' }
  const uses = new Map<string, number>()
  data.features.forEach((_, shape) => { const name = text(shape, 'name'); if (name) uses.set(name, (uses.get(name) ?? 0) + 1) })
  const found = new Map<string, NamedPlace>()
  data.features.forEach(({ geometry }, shape) => {
    const isLine = geometry.type === 'LineString' || geometry.type === 'MultiLineString'
    const own = text(shape, 'name')
    const name = own ? !isLine && uses.get(own)! > 1 ? [own, text(shape, 'address')].filter(Boolean).join(', ') : own : isLine ? text(shape, 'ref') : ''
    if (!name) return
    const one = found.get(name)
    if (one) one.shapes.push(shape)
    else found.set(name, { name, shapes: [shape], isLine })
  })
  const order = new Intl.Collator('en-US', { numeric: true })
  all = [...found.values()].sort((a, b) => order.compare(a.name, b.name))
  named.set(data, all)
  return all
}
/** The shapes that were hidden one by one. */
export function hiddenShapes(layer: Pick<Layer, 'source'>): number[] {
  const { source } = layer
  if (source.kind !== 'shapes' || !source.hiddenPlaces?.length) return []
  const hidden = new Set(source.hiddenPlaces)
  return (namedPlaces(layer) ?? []).flatMap(({ name, shapes }) => (hidden.has(name) ? shapes : []))
}
