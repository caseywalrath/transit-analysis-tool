import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { FileShape } from '../src/engines/files/shapes.ts'
import { addDrawings, addLayer, layerFile, nameIn } from '../src/project/addShapes.ts'
import { brokenLinks } from '../src/project/check.ts'
import { membersOf } from '../src/project/items.ts'
import type { ShapesLayer } from '../src/project/routes.ts'
import { layerShapesOut } from '../src/project/shapesOut.ts'
import { createProjectStore } from '../src/project/store.ts'
import type { FileRef, Id, Project } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const SHAPES: FileShape[] = [
  { geometry: { type: 'point', at: [-105, 39.7] }, name: 'Depot', fields: { NAME: 'Depot', seats: 12 } },
  { geometry: { type: 'line', path: [[-105, 39.7], [-104.9, 39.7]] }, color: '#123456', fields: { seats: 3 } },
  { geometry: { type: 'polygon', parts: [[[[-105, 39.7], [-104.9, 39.7], [-104.9, 39.8], [-105, 39.7]]]] }, name: 'Park', fields: { NAME: 'Park' } },
]
const FILE: FileRef = { id: 'file', name: 'City', kind: 'data', bytes: 3 }
const changed = <T>(change: (draft: Project) => T) => {
  const store = createProjectStore(sampleProject())
  let result!: T
  store.edit('Add file', (draft) => { result = change(draft) })
  assert.deepEqual(brokenLinks(store.get()), [])
  return { project: store.get(), result }
}

test('several shapes become drawings in one group, in the order of the file', () => {
  const { project, result: ids } = changed((draft) => addDrawings(draft, SHAPES, 'City'))
  const drawings = ids.map((id) => project.features[id]!)
  assert.deepEqual(drawings.map(({ type, name, look }) => [type, name, look?.color]), [['point', 'Depot', undefined], ['line', 'Line 1', '#123456'], ['polygon', 'Park', undefined]])
  const [groupId] = project.order as [Id]
  assert.deepEqual([project.groups[groupId]!.name, membersOf(project, groupId)], ['City', ids])
})

test('one shape needs no group', () => {
  const { project, result: [id] } = changed((draft) => addDrawings(draft, SHAPES.slice(0, 1), 'City'))
  assert.equal(project.order[0], id)
  assert.deepEqual(project.features[id!], { type: 'point', id, name: 'Depot', at: [-105, 39.7], role: null })
})

test('a layer knows its file, its kinds of shapes and which column names them', () => {
  const { project, result: id } = changed((draft) => addLayer(draft, SHAPES, FILE, 'NAME'))
  assert.deepEqual(project.layers[id], { id, name: 'City', source: { kind: 'shapes', fileId: 'file', has: ['point', 'line', 'polygon'], nameColumn: 'NAME' } })
  assert.deepEqual([project.order[0], project.files.file], [id, FILE])
  const plain = changed((draft) => addLayer(draft, SHAPES.slice(1, 2), FILE, undefined))
  assert.deepEqual(plain.project.layers[plain.result]!.source, { kind: 'shapes', fileId: 'file', has: ['line'] })
})

test('names come from a column, if it says anything', () => {
  const [depot, line] = SHAPES as [FileShape, FileShape]
  assert.deepEqual([nameIn(depot, 'NAME'), nameIn(depot, 'seats'), nameIn(line, 'NAME'), nameIn(depot, undefined), nameIn({ fields: { NAME: '  ' } }, 'NAME')], ['Depot', '12', undefined, undefined, undefined])
})

test('a layer comes out of its file with every column, whole or in part', async () => {
  const data = JSON.parse(await layerFile(SHAPES).text()) as GeoJSON.FeatureCollection
  const { project, result: id } = changed((draft) => addLayer(draft, SHAPES, FILE, 'NAME'))
  const layer = { ...project.layers[id]!, look: { color: '#654321' } } as ShapesLayer
  const all = layerShapesOut(layer, data, [])
  assert.deepEqual(all.map(({ geometry }) => geometry), SHAPES.map(({ geometry }) => geometry))
  // A color in the file wins over the layer's.
  assert.deepEqual(all.map(({ name, color }) => [name, color]), [['Depot', '#654321'], [undefined, '#123456'], ['Park', '#654321']])
  assert.deepEqual(all.map(({ fields }) => fields.seats), [12, 3, undefined])
  assert.deepEqual(layerShapesOut(layer, data, [2, 9]).map(({ name }) => name), ['Park'])
})
