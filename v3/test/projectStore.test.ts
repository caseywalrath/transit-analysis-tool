import assert from 'node:assert/strict'
import { test } from 'node:test'
import { brokenLinks } from '../src/project/check.ts'
import { newId, newProject } from '../src/project/create.ts'
import { createProjectStore, type ProjectStore } from '../src/project/store.ts'
import type { Project } from '../src/project/types.ts'

/** Repeatable random numbers (mulberry32), so a failure can be run again. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One random change: add, rename, move, regroup, restyle or delete a point, or edit the study setup. */
function randomEdit(store: ProjectStore, next: () => number): void {
  const ids = Object.keys(store.get().features)
  const id = ids[Math.floor(next() * ids.length)]
  const pick = Math.floor(next() * 6)
  store.edit(`edit ${pick}`, (draft) => {
    const point = id === undefined ? undefined : draft.features[id]
    if (pick === 0 || point?.type !== 'point') {
      const added = newId()
      draft.features[added] = { type: 'point', id: added, name: 'Point', at: [next(), next()], role: null }
      draft.order.unshift(added)
    } else if (pick === 1) point.name = `Point ${next()}`
    else if (pick === 2) point.at = [next(), next()]
    else if (pick === 3) point.look = { ...point.look, size: next() }
    else if (pick === 4) draft.study.near.bus = { along: 'streets', minutes: Math.round(next() * 10) }
    else {
      delete draft.features[point.id]
      draft.order = draft.order.filter((item) => item !== point.id)
    }
  })
}

test('any run of edits undoes to the start and redoes to the end', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const next = random(seed)
    const store = createProjectStore(newProject())
    const states: Project[] = [store.get()]
    for (let i = 0; i < 60; i++) {
      if (next() < 0.2) {
        store.beginGesture('drag')
        for (let j = 0; j < 4; j++) randomEdit(store, next)
        store.endGesture()
      } else randomEdit(store, next)
      if (store.get() !== states.at(-1)) states.push(store.get())
      assert.deepEqual(brokenLinks(store.get()), [], `seed ${seed}`)
    }
    for (const state of states.slice(0, -1).reverse()) {
      store.undo()
      assert.equal(store.get(), state, `undo, seed ${seed}`)
    }
    assert.equal(store.undoLabel(), null)
    for (const state of states.slice(1)) {
      store.redo()
      assert.equal(store.get(), state, `redo, seed ${seed}`)
    }
    assert.equal(store.redoLabel(), null)
  }
})

const rename = (name: string) => (draft: Project) => { draft.name = name }

test('an edit that changes nothing is not a step', () => {
  const store = createProjectStore(newProject('A'))
  store.edit('rename', rename('A'))
  assert.equal(store.undoLabel(), null)
  store.beginGesture('drag')
  store.endGesture()
  assert.equal(store.undoLabel(), null)
})

test('a gesture is one step, and can be canceled', () => {
  const store = createProjectStore(newProject('A'))
  store.beginGesture('typing')
  for (const name of ['B', 'BC', 'BCD']) store.edit('rename', rename(name))
  assert.equal(store.undoLabel(), 'typing')
  store.endGesture()
  store.undo()
  assert.equal(store.get().name, 'A')
  store.redo()
  assert.equal(store.get().name, 'BCD')
  store.beginGesture('typing')
  store.edit('rename', rename('Z'))
  store.cancelGesture()
  assert.equal(store.get().name, 'BCD')
  assert.equal(store.undoLabel(), 'typing')
})

test('undo in the middle of a gesture undoes the gesture', () => {
  const store = createProjectStore(newProject('A'))
  store.edit('first', rename('B'))
  store.beginGesture('typing')
  store.edit('rename', rename('C'))
  store.undo()
  assert.equal(store.get().name, 'B')
  store.undo()
  assert.equal(store.get().name, 'A')
})

test('a new edit clears redo', () => {
  const store = createProjectStore(newProject('A'))
  store.edit('b', rename('B'))
  store.undo()
  store.edit('c', rename('C'))
  assert.equal(store.redoLabel(), null)
})

test('computed output is not a step, keeps redo, and goes with the state it was computed from', () => {
  const store = createProjectStore(newProject('A'))
  store.derive((draft) => { draft.study.feedDate = '20260101' })
  assert.equal(store.undoLabel(), null)
  store.edit('b', rename('B'))
  store.derive((draft) => { draft.study.feedDate = '20260202' })
  store.undo()
  assert.equal(store.get().study.feedDate, '20260101')
  store.derive((draft) => { draft.study.feedDate = '20260303' })
  store.redo()
  assert.deepEqual([store.get().name, store.get().study.feedDate], ['B', '20260202'])
  store.beginGesture('drag')
  store.derive((draft) => { draft.study.feedDate = '20260404' })
  store.endGesture()
  assert.equal(store.undoLabel(), 'b')
})

test('history holds 100 steps, and opening a project clears it', () => {
  const store = createProjectStore(newProject('start'))
  for (let i = 0; i < 130; i++) store.edit(`${i}`, rename(`${i}`))
  let steps = 0
  while (store.undoLabel() !== null) { store.undo(); steps++ }
  assert.equal(steps, 100)
  assert.equal(store.get().name, '29')
  store.open(newProject('other'))
  assert.deepEqual([store.get().name, store.undoLabel(), store.redoLabel()], ['other', null, null])
})

test('listeners hear every change until they leave', () => {
  const store = createProjectStore(newProject('A'))
  let heard = 0
  const leave = store.subscribe(() => heard++)
  store.edit('b', rename('B'))
  store.edit('b', rename('B'))
  store.undo()
  leave()
  store.redo()
  assert.equal(heard, 2)
})

test('the project cannot be changed outside edit()', () => {
  const store = createProjectStore(newProject('A'))
  assert.throws(() => { store.get().study.census.year = 2000 }, TypeError)
  store.edit('b', rename('B'))
  assert.throws(() => { store.get().name = 'C' }, TypeError)
  store.open(newProject('other'))
  assert.throws(() => { store.get().name = 'C' }, TypeError)
})

test('broken links are found', () => {
  const project = newProject()
  const point = { type: 'point' as const, id: 'p', name: 'P', at: [0, 0] as [number, number], role: null, groupId: 'gone' }
  assert.deepEqual(brokenLinks({ ...project, features: { p: point } }), ['p is missing from order', 'p is in a missing group'])
  assert.deepEqual(brokenLinks({ ...project, order: ['q'] }), ['order has unknown q'])
  assert.deepEqual(brokenLinks({ ...project, study: { ...project.study, areaId: 'q' } }), ['the study area is missing'])
})
