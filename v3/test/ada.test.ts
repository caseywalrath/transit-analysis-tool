// Which transit routes carry the paratransit requirement, and how that is saved.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adaOf, setAda, usualAda } from '../src/project/ada.ts'
import { addFeed } from '../src/project/addShapes.ts'
import { copyRoute, readFeed } from '../src/data/feeds.ts'
import { brokenLinks } from '../src/project/check.ts'
import { addCopy } from '../src/project/copyRoute.ts'
import { newProject } from '../src/project/create.ts'
import { partsOf } from '../src/project/network.ts'
import { readProject } from '../src/project/open.ts'
import { isFeed, routeKey, type FeedLayer } from '../src/project/routes.ts'
import { createProjectStore } from '../src/project/store.ts'
import { setMode } from '../src/project/transit.ts'
import { openDatabase } from '../src/storage.ts'
import { sampleProject } from './fixtures/sample.ts'
import { timetable, zipped } from './fixtures/timetable.ts'

const tools = { pause: async () => {}, progress: () => {} }

test('only commuter rail is exempt until someone says otherwise', () => {
  assert.deepEqual((['bus', 'brt', 'lightRail', 'streetcar', 'subway', 'ferry', 'gondola'] as const).map(usualAda), Array(7).fill('required'))
  assert.equal(usualAda('commuterRail'), 'exempt')
})

test('a drawn transit route saves only what differs, with undo, and survives a project file', () => {
  const store = createProjectStore(sampleProject())
  const { mode } = store.get().transitRoutes.r15!
  const now = () => adaOf(store.get(), 'r15', mode)
  assert.equal(now(), 'required')
  store.edit('Set ADA paratransit', (draft) => setAda(draft, 'r15', mode, 'exempt'))
  assert.deepEqual([now(), store.get().transitRoutes.r15!.ada], ['exempt', 'exempt'])
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(store.get()))), store.get())
  store.undo()
  assert.deepEqual([now(), 'ada' in store.get().transitRoutes.r15!], ['required', false])
  store.redo()
  store.edit('Set ADA paratransit', (draft) => setAda(draft, 'r15', mode, 'required'))
  assert.equal('ada' in store.get().transitRoutes.r15!, false)
  // What was chosen stays when the mode changes. What was not follows the mode.
  store.edit('Set ADA paratransit', (draft) => setAda(draft, 'r15', mode, 'exempt'))
  for (const one of ['r15', 'r0']) store.edit('Set mode', (draft) => setMode(draft, one, 'commuterRail'))
  store.edit('Set mode', (draft) => setMode(draft, 'r15', 'bus'))
  assert.deepEqual([now(), adaOf(store.get(), 'r0', 'commuterRail')], ['exempt', 'exempt'])
})

test('a timetable has one for each transit route, which its copy takes over', async () => {
  const draft = newProject()
  const zip = zipped(timetable())
  await openDatabase('files', ['files']).write([{ store: 'files', key: 'city', value: zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) }])
  const feed = (await readFeed({ fileId: 'city' }, tools))!
  const layerId = addFeed(draft, { id: 'city', name: 'feed', kind: 'gtfs', bytes: zip.length }, 'City', feed.busiest)
  const source = () => { const layer = draft.layers[layerId]; assert.ok(isFeed(layer)); return layer.source }
  const [br, cx] = [routeKey(layerId, 'BR'), routeKey(layerId, 'CX')]
  setAda(draft, br, 'bus', 'exempt')
  setAda(draft, cx, 'bus', 'required')
  assert.deepEqual([source().ada, adaOf(draft, br, 'bus'), adaOf(draft, cx, 'bus')], [{ BR: 'exempt' }, 'exempt', 'required'])
  const id = addCopy(draft, draft.layers[layerId] as FeedLayer, feed.routes.find((route) => route.id === 'BR')!, (await copyRoute({ fileId: 'city', routeId: 'BR', dates: feed.busiest, parts: partsOf(draft.study) }, tools))!)
  assert.deepEqual([adaOf(draft, id, 'bus'), brokenLinks(draft)], ['exempt', []])
  setAda(draft, br, 'bus', 'required')
  assert.equal('ada' in source(), false)
  // What is not there changes nothing.
  const before = structuredClone(draft)
  for (const key of ['gone', 'gone/BR']) setAda(draft, key, 'bus', 'exempt')
  assert.deepEqual([draft, adaOf(draft, 'gone', 'bus')], [before, 'required'])
})
