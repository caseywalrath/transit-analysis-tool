// Adding shapes read from a file, as drawings or as a layer.
import { columnsOf } from '../engines/files/fields.ts'
import { toGeoJson } from '../engines/files/geojson.ts'
import { forecastIn } from '../engines/forecast.ts'
import type { FileShape } from '../engines/files/shapes.ts'
import { addFeature } from './add.ts'
import { dropUnusedFiles, listFirst } from './arrange.ts'
import { newId } from './create.ts'
import { isFeed } from './routes.ts'
import type { FeedSource, FileRef, Id, Layer, Project, ShapesSource } from './types.ts'

/** What a shape is called when `column` names the shapes. */
export const nameIn = ({ fields }: Pick<FileShape, 'fields'>, column: string | undefined): string | undefined => {
  const value = column === undefined ? undefined : fields[column]
  return value === undefined ? undefined : String(value).trim() || undefined
}

/** Adds each shape as a feature, in a group named after the file when there are several. Returns their ids, first in the file first. */
export function addDrawings(draft: Project, shapes: readonly FileShape[], title: string): Id[] {
  const groupId = shapes.length > 1 ? newId() : undefined
  // The list shows the last one added first, so this keeps the order of the file.
  const ids = shapes.toReversed().map(({ geometry, name, color }) =>
    addFeature(draft, { ...geometry, ...(geometry.type === 'point' && { role: null }), ...(name && { name }), ...(color && { look: { color } }), ...(groupId && { groupId }) } as Parameters<typeof addFeature>[1])).reverse()
  if (groupId) {
    draft.groups[groupId] = { id: groupId, name: title }
    listFirst(draft, groupId)
  }
  return ids
}

/** The file a layer keeps: every column, with a color of its own as one of them. */
export const layerFile = (shapes: readonly FileShape[]): Blob =>
  new Blob([JSON.stringify(toGeoJson(shapes.map(({ geometry, color, fields }) => ({ geometry, fields: color ? { ...fields, color } : fields }))))], { type: 'application/geo+json' })

/** Its columns with residents or jobs in future years. */
export const forecastOf = (shapes: readonly FileShape[]) => forecastIn(columnsOf(shapes.map(({ fields }) => fields)), new Date().getFullYear(), 'import')

const KINDS = ['point', 'line', 'polygon'] as const
export const kindsIn = (shapes: readonly FileShape[]): ShapesSource['has'] => KINDS.filter((kind) => shapes.some(({ geometry }) => geometry.type === kind))
export function addLayer(draft: Project, shapes: readonly FileShape[], file: FileRef, nameColumn: string | undefined): Id {
  const id = newId()
  const has = kindsIn(shapes)
  const forecast = has.includes('polygon') ? forecastOf(shapes) : null
  draft.files[file.id] = file
  draft.layers[id] = { id, name: file.name, source: { kind: 'shapes', fileId: file.id, has, ...(nameColumn !== undefined && { nameColumn }), ...(forecast && { forecast }) } } satisfies Layer
  listFirst(draft, id)
  return id
}
/** Adds a transit feed as a layer. */
/** Another file in place of one that is gone. Whatever goes by its transit routes keeps to their ids. */
export function setFeedFile(draft: Project, id: Id, file: FileRef, dates: FeedSource['dates']): void {
  const layer = draft.layers[id]
  if (!isFeed(layer)) return
  draft.files[file.id] = file
  Object.assign(layer.source, { fileId: file.id, dates })
  dropUnusedFiles(draft)
}
export function addFeed(draft: Project, file: FileRef, name: string, dates: FeedSource['dates'], from?: FeedSource['from']): Id {
  const id = newId()
  draft.files[file.id] = file
  draft.layers[id] = { id, name, source: { kind: 'feed', fileId: file.id, dates, ...(from && { from }) } }
  listFirst(draft, id)
  return id
}
