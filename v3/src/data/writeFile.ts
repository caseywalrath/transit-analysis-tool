// Makes the files people save. Runs in the worker.
import { strToU8, zipSync } from 'fflate'
import { writeCsv } from '../engines/files/csv.ts'
import { toGeoJson } from '../engines/files/geojson.ts'
import { writeKml } from '../engines/files/kml.ts'
import { writeShapefiles } from '../engines/files/shapefile.ts'
import type { FileShape } from '../engines/files/shapes.ts'
import { gtfsFiles, type FeedOut } from '../engines/gtfs/write.ts'
import { packProject } from '../project/projectFile.ts'
import type { Id, Project } from '../project/types.ts'

export type ShapeFormat = 'geojson' | 'csv' | 'kml' | 'shapefile'
export type Wanted =
  | { format: 'project'; project: Project; files: { id: Id; data: Blob | ArrayBuffer }[] }
  | { format: 'gtfs'; feed: FeedOut }
  | { format: ShapeFormat; shapes: readonly FileShape[]; title: string }

export async function writeFile(wanted: Wanted): Promise<Blob> {
  switch (wanted.format) {
    case 'project': {
      const files = await Promise.all(wanted.files.map(async ({ id, data }) => ({ id, bytes: new Uint8Array(await new Blob([data]).arrayBuffer()) })))
      return new Blob([packProject(wanted.project, files) as BlobPart], { type: 'application/zip' })
    }
    case 'gtfs': {
      const files = gtfsFiles(wanted.feed)
      if (!files) throw new Error('No trips')
      return new Blob([zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))) as BlobPart], { type: 'application/zip' })
    }
    case 'geojson': return new Blob([JSON.stringify(toGeoJson(wanted.shapes))], { type: 'application/geo+json' })
    // The mark in front is how Excel knows it is UTF-8.
    case 'csv': return new Blob(['\uFEFF', writeCsv(wanted.shapes)], { type: 'text/csv' })
    case 'kml': return new Blob([writeKml(wanted.shapes, wanted.title)], { type: 'application/vnd.google-earth.kml+xml' })
    case 'shapefile': return new Blob([zipSync(Object.fromEntries(writeShapefiles(wanted.shapes, wanted.title))) as BlobPart], { type: 'application/zip' })
  }
}
