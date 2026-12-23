import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { createAutosave } from '../src/project/autosave.ts'
import { newId, newProject } from '../src/project/create.ts'
import { openLibrary, SavedElsewhere } from '../src/project/library.ts'
import { OpenError, readProject } from '../src/project/open.ts'
import { createProjectStore } from '../src/project/store.ts'
import type { Project } from '../src/project/types.ts'
import { openDatabase } from '../src/storage.ts'

const library = openLibrary()
const rename = (name: string) => (draft: Project) => { draft.name = name }
const until = async (ready: () => boolean) => { for (let i = 0; i < 200 && !ready(); i++) await new Promise((resolve) => setTimeout(resolve, 5)); assert.ok(ready(), 'timed out') }
afterEach(() => mock.timers.reset())

test('a database write is all or nothing', async () => {
  const database = openDatabase('test', ['a', 'b'])
  await database.write([{ store: 'a', key: 'one', value: 1 }, { store: 'b', key: 'two', value: 2 }])
  assert.equal(await database.get('b', 'two'), 2)
  await assert.rejects(database.write([{ store: 'a', key: 'one', value: 9 }, { store: 'b', key: 'two', value: () => {} }]))
  assert.deepEqual([await database.get('a', 'one'), await database.keys('b')], [1, ['two']])
})

test('a project comes back as it was saved', async () => {
  const project = newProject('Saved')
  assert.equal(await library.save(project, 0), 1)
  assert.deepEqual(await library.load(project.id), { project, revision: 1 })
  assert.equal((await library.cards()).find(({ id }) => id === project.id)?.name, 'Saved')
  await library.remove(project.id)
  assert.equal(await library.load(project.id), null)
})

test('saving over a newer copy from another tab is refused', async () => {
  const project = newProject('Shared')
  await library.save(project, 0)
  await library.save({ ...project, name: 'From tab 1' }, 1)
  await assert.rejects(library.save({ ...project, name: 'From tab 2' }, 1), SavedElsewhere)
  assert.equal((await library.load(project.id))?.project.name, 'From tab 1')
})

test('damaged, newer and unrelated data is refused with the reason', () => {
  const project = newProject()
  const problem = (data: unknown) => { try { readProject(data); return null } catch (error) { return error instanceof OpenError ? error.problem : error } }
  assert.equal(problem(project), null)
  assert.equal(problem(null), 'notProject')
  assert.equal(problem({ type: 'FeatureCollection' }), 'notProject')
  assert.equal(problem({ ...project, version: project.version + 1 }), 'newer')
  assert.equal(problem({ ...project, order: ['gone'] }), 'damaged')
  assert.equal(problem({ ...project, features: undefined }), 'damaged')
})

test('files no project uses are deleted after a day', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const used = newId()
  await library.addFile(used, new ArrayBuffer(4))
  await library.addFile('orphan', new ArrayBuffer(4))
  await library.save({ ...newProject(), files: { [used]: { id: used, name: 'feed.zip', kind: 'gtfs', bytes: 4 } } }, 0)
  await library.clearUnusedFiles()
  assert.ok(await library.readFile('orphan'))
  mock.timers.setTime(1_800_000_000_000 + 25 * 3_600_000)
  await library.addFile('fresh', new ArrayBuffer(4))
  await library.clearUnusedFiles()
  assert.equal(await library.readFile('orphan'), null)
  assert.ok(await library.readFile(used))
  assert.ok(await library.readFile('fresh'))
  // Used again within the day, then not: the day starts over.
  const holder = { ...newProject(), files: { fresh: { id: 'fresh', name: 'parks', kind: 'data' as const, bytes: 4 } } }
  await library.save(holder, 0)
  await library.clearUnusedFiles()
  await library.save({ ...holder, files: {} }, 1)
  mock.timers.setTime(1_800_000_000_000 + 75 * 3_600_000)
  await library.clearUnusedFiles()
  assert.ok(await library.readFile('fresh'))
  mock.timers.setTime(1_800_000_000_000 + 100 * 3_600_000)
  await library.clearUnusedFiles()
  assert.equal(await library.readFile('fresh'), null)
})

test('autosave saves the latest state once changes stop', async () => {
  const saves: string[] = []
  const store = createProjectStore(newProject('A'))
  const autosave = createAutosave(store, { save: async ({ name }, revision) => { saves.push(name); return revision + 1 } }, 0, 10)
  for (const name of ['B', 'C', 'D']) store.edit('rename', rename(name))
  assert.equal(autosave.status(), 'saving')
  await until(() => autosave.status() === 'saved')
  assert.deepEqual(saves, ['D'])
  store.undo()
  await until(() => saves.length === 2)
  assert.deepEqual(saves, ['D', 'C'])
})

test('a change made while saving is saved too', async () => {
  const saves: [string, number][] = []
  let finish = () => {}
  const store = createProjectStore(newProject('A'))
  const autosave = createAutosave(store, { save: ({ name }, revision) => { saves.push([name, revision]); return new Promise((resolve) => { finish = () => resolve(revision + 1) }) } }, 3, 5)
  store.edit('rename', rename('B'))
  await until(() => saves.length === 1)
  store.edit('rename', rename('C'))
  finish()
  await until(() => saves.length === 2)
  finish()
  await until(() => autosave.status() === 'saved')
  assert.deepEqual(saves, [['B', 3], ['C', 4]])
})

test('a failed save says so and succeeds on the next change', async () => {
  let full = true
  const store = createProjectStore(newProject('A'))
  const autosave = createAutosave(store, { save: async (_, revision) => { if (full) throw new DOMException('Full', 'QuotaExceededError'); return revision + 1 } }, 0, 5)
  store.edit('rename', rename('B'))
  await until(() => autosave.status() === 'notSaved')
  full = false
  store.edit('rename', rename('C'))
  assert.equal(autosave.status(), 'notSaved')
  await until(() => autosave.status() === 'saved')
})

test('a project another tab saved over continues as a separate project', async () => {
  const project = newProject('Mine')
  const theirs = { ...project, name: 'Theirs' }
  await library.save(theirs, 0)
  const store = createProjectStore(project)
  const autosave = createAutosave(store, library, 0, 5)
  store.edit('rename', rename('Mine, edited'))
  await until(() => autosave.status() === 'saved')
  assert.notEqual(store.get().id, project.id)
  assert.equal((await library.load(project.id))?.project.name, 'Theirs')
  assert.equal((await library.load(store.get().id))?.project.name, 'Mine, edited')
  assert.equal(store.undoLabel(), 'rename')
  // Undo must not lead back to the other tab's project.
  const { id } = store.get()
  store.undo()
  assert.deepEqual([store.get().id, store.get().name], [id, 'Mine'])
  assert.equal(await autosave.flush(), true)
  assert.equal((await library.load(project.id))?.project.name, 'Theirs')
})

test('flush says whether everything is saved, with changes made meanwhile', async () => {
  let full = false
  const store = createProjectStore(newProject('A'))
  const saves: string[] = []
  const autosave = createAutosave(store, { save: async ({ name }, revision) => {
    if (full) throw new DOMException('Full', 'QuotaExceededError')
    saves.push(name)
    if (name === 'B') store.edit('rename', rename('C'))
    return revision + 1
  } }, 0, 5)
  store.edit('rename', rename('B'))
  assert.deepEqual(await Promise.all([autosave.flush(), autosave.flush()]), [true, true])
  assert.deepEqual(saves, ['B', 'C'])
  full = true
  store.edit('rename', rename('D'))
  assert.equal(await autosave.flush(), false)
  assert.equal(autosave.unsaved()?.project.name, 'D')
  // Ends the retries, which would keep the test running.
  full = false
  assert.equal(await autosave.flush(), true)
})

test('a new project is not saved until it is changed', async () => {
  const saves: string[] = []
  const store = createProjectStore(newProject('A'))
  const autosave = createAutosave(store, { save: async ({ name }) => { saves.push(name); return 1 } }, 0, 5)
  store.open(newProject('B'))
  autosave.opened(0)
  await new Promise((resolve) => setTimeout(resolve, 30))
  await autosave.flush()
  assert.deepEqual(saves, [])
})
