// The shapes of layers, read from the browser's files once and shared by the map, the table and exports.
import type { FeatureCollection } from 'geojson'
import { openedFeed, readFeed } from './feeds.ts'
import type { Id, Layer } from './project/types.ts'
import { library } from './session.ts'

const read = new Map<Id, Promise<FeatureCollection | null>>()
/** What was read, for asking without waiting. */
const known = new Map<Id, FeatureCollection | null>()

/** Null when the file is not in this browser. A file never changes, so it is read once; a missing one may still come with a project file. */
export function layerData({ source: { fileId, kind } }: Pick<Layer, 'source'>): Promise<FeatureCollection | null> {
  if (kind === 'feed') return readFeed(fileId).then((feed) => feed && feed.shapes)
  let reading = read.get(fileId)
  if (!reading) {
    reading = library.readFile(fileId).then(async (file) => {
      const data = file && JSON.parse(await new Blob([file]).text()) as FeatureCollection
      known.set(fileId, data)
      if (!data) read.delete(fileId)
      return data
    })
    read.set(fileId, reading)
    // Storage can fail for a moment, so the next one to ask tries again.
    reading.catch(() => read.delete(fileId))
  }
  return reading
}
export function knownData(layer: Pick<Layer, 'source'>): FeatureCollection | null | undefined {
  if (layer.source.kind === 'shapes') return known.get(layer.source.fileId)
  const feed = openedFeed(layer)
  return feed && feed.shapes
}
