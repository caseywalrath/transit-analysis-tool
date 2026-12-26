// Finding what is inside feeds and layers: stops, and the values in tables.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Feature } from 'geojson'
import { feeds, type OpenedFeed } from '../src/feeds.ts'
import { knownData, layerData, releaseData } from '../src/layerData.ts'
import { newProject } from '../src/project/create.ts'
import type { FeedLayer, ShapesLayer } from '../src/project/routes.ts'
import type { Project } from '../src/project/types.ts'
import { library } from '../src/session.ts'
import { prepareLayers, searchStops, searchValues, shapesWith } from '../src/ui/search/contents.ts'

const shape = (properties: Record<string, unknown>): Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [-105, 39.7] } })
async function withLayer(rows: Record<string, unknown>[], more: Partial<ShapesLayer> = {}, source: Partial<ShapesLayer['source']> = {}): Promise<{ project: Project; layer: ShapesLayer }> {
  const fileId = `file-${Math.random()}`
  await library.addFile(fileId, new Blob([JSON.stringify({ type: 'FeatureCollection', features: rows.map(shape) })]))
  const layer = { id: `layer-${fileId}`, name: 'Parcels', source: { kind: 'shapes', fileId, has: ['point'], ...source }, ...more } as ShapesLayer
  const project = newProject()
  project.layers[layer.id] = layer
  project.order.push(layer.id)
  await layerData(layer)
  await prepareLayers(project)
  return { project, layer }
}
const found = (project: Project, text: string) => searchValues(project, text).some.map(({ column, value, count }) => [column, value, count])
const ROWS = [{ owner: 'City of Denver', use: 'Park', acres: 12.5 }, { owner: 'Denver', use: 'Park', acres: 612 }, { owner: 'East Denver LLC', use: 'Retail', acres: 1612 }]

test('texts match anywhere, exact ones first, and equal ones are one row', async () => {
  const { project, layer } = await withLayer(ROWS)
  assert.deepEqual(found(project, 'denver'), [['owner', 'Denver', 1], ['owner', 'City of Denver', 1], ['owner', 'East Denver LLC', 1]])
  assert.deepEqual(found(project, ' PARK '), [['use', 'Park', 2]])
  assert.deepEqual(shapesWith({ layer, column: 'use', value: 'Park' }), [0, 1])
  assert.deepEqual(found(project, 'p'), [])
})

test('numbers have to be equal', async () => {
  const { project, layer } = await withLayer(ROWS)
  assert.deepEqual(found(project, '612'), [['acres', 612, 1]])
  assert.deepEqual(found(project, '1,612'), [['acres', 1612, 1]])
  assert.deepEqual(found(project, '12.5'), [['acres', 12.5, 1]])
  assert.deepEqual(found(project, '.'), [])
  assert.deepEqual(shapesWith({ layer, column: 'acres', value: 612 }), [1])
})

test('what a filter leaves out is not found, and another filter is read again', async () => {
  const { project, layer } = await withLayer(ROWS, { filter: { conditions: [{ field: 'use', op: 'eq', value: 'Park' }] } })
  assert.deepEqual(found(project, 'retail'), [])
  assert.deepEqual(found(project, '1612'), [])
  const next = { ...project, layers: { [layer.id]: { ...layer, filter: { conditions: [{ field: 'use', op: 'eq', value: 'Retail' }] } } as ShapesLayer } }
  assert.deepEqual(found(next, 'retail'), [])
  await prepareLayers(next)
  assert.deepEqual(found(next, 'retail'), [['use', 'Retail', 1]])
})

test('the names of places from OpenStreetMap are left to the list', async () => {
  const { project } = await withLayer([{ name: 'City Park', operator: 'City of Denver' }], {}, { from: { places: 'parks', box: [-105, 39, -104, 40] } })
  assert.deepEqual(found(project, 'city'), [['operator', 'City of Denver', 1]])
})

test('nothing opens a file, and nothing is found once it is let go of', async () => {
  const { project, layer } = await withLayer(ROWS)
  releaseData(new Set())
  assert.deepEqual(found(project, 'denver'), [])
  await prepareLayers(project)
  assert.equal(knownData(layer), undefined)
  assert.deepEqual(found(project, 'denver'), [])
})

test('only the best hundred are kept, and all are counted', async () => {
  const { project } = await withLayer(Array.from({ length: 5000 }, (_, i) => ({ id: `Lot ${i}` })))
  const { some, total } = searchValues(project, 'lot 4999')
  assert.deepEqual([some.length, total], [1, 1])
  const all = searchValues(project, 'lot')
  assert.deepEqual([all.some.length, all.total], [100, 5000])
})

test('stops are found by name anywhere and by the start of their code', () => {
  const stops = [['a', 'Broadway & Colfax', '1500'], ['b', 'Colfax & York', '215'], ['c', 'Union Station', '15']].map(([id, name, code]) => ({ id: id!, name: name!, code: code!, at: [-105, 39.7] as [number, number], routes: [] }))
  feeds.set({ opened: { f: { routes: [{}, {}], stops } as unknown as OpenedFeed } })
  const layer = { id: 'l', name: 'City', source: { kind: 'feed', fileId: 'f' } } as unknown as FeedLayer
  const named = (text: string) => searchStops([layer], text).some.map(({ name }) => name)
  assert.deepEqual(named('colfax'), ['Colfax & York', 'Broadway & Colfax'])
  assert.deepEqual(named('15'), ['Union Station', 'Broadway & Colfax'])
  assert.deepEqual(named('c'), [])
  assert.equal(searchStops([layer], 'york').some[0]!.shape, 3)
})
