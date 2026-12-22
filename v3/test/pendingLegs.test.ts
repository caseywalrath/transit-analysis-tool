import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as later } from 'node:timers/promises'
import { followLegs, followProject } from '../src/project/pendingLegs.ts'
import { moveHandle } from '../src/project/shape.ts'
import { createProjectStore } from '../src/project/store.ts'
import { makeTransitRoute } from '../src/project/transit.ts'
import type { LngLat, RouteFeature } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const route: RouteFeature = { type: 'route', id: 'r', name: 'r', path: [[0, 0], [0, 1], [1, 1], [2, 1]], waypoints: [0, 1, 2, 3] }
const at = (index: number) => ({ part: 0, ring: 0, index })

/** A project with one route feature, and streets that turn a corner between any two places. */
function setUp() {
  const sample = sampleProject()
  const store = createProjectStore({ ...sample, features: { ...sample.features, r: route }, order: ['r', ...sample.order] })
  const asked: string[] = []
  const status: (string | null)[] = []
  const net = { isDown: false, wait: null as Promise<unknown> | null }
  const legs = followLegs(async (from, to) => {
    asked.push(`${from} ${to}`)
    await net.wait
    if (net.isDown) throw new Error('No answer')
    return [from, [from[0], to[1]], to]
  }, (now) => { if (status.at(-1) !== now) status.push(now) })
  followProject(legs, store)
  const move = (index: number, to: LngLat, label = 'Move point') => store.edit(label, ({ features }) => { features.r = moveHandle(store.get().features.r as RouteFeature, at(index), to) as RouteFeature })
  return { store, asked, status, net, legs, move, now: () => store.get().features.r as RouteFeature }
}

test('both legs beside a moved point follow streets, and undo takes one step', async () => {
  const { store, asked, status, move, now } = setUp()
  move(1, [3, 3])
  await later()
  assert.deepEqual(asked, ['0,0 3,3', '3,3 1,1'])
  assert.deepEqual([now().path.length, now().pending, status], [6, undefined, [null, 'waiting', null]])
  store.undo()
  assert.deepEqual(now(), route)
})
test('undoing a later change does not leave the legs straight', async () => {
  const { store, net, move, now } = setUp()
  let answer = () => {}
  net.wait = new Promise<void>((resolve) => { answer = resolve })
  move(3, [5, 5])
  store.edit('Rename', ({ features }) => { features.r!.name = 'New' })
  answer()
  await later()
  assert.deepEqual([now().name, now().path.length], ['New', 5])
  store.undo()
  await later()
  assert.deepEqual([now().name, now().path.length, now().pending], ['r', 5, undefined])
})
test('nothing is asked during a drag', async () => {
  const { store, asked, move, now } = setUp()
  store.beginGesture('Move point')
  move(0, [7, 7])
  move(0, [8, 8])
  assert.deepEqual(asked, [])
  store.endGesture()
  await later()
  assert.deepEqual([asked, now().path.length], [['8,8 0,1'], 5])
})
test('failed legs are asked again on retry, and stay quiet once dismissed', async () => {
  const { asked, status, net, legs, move, now } = setUp()
  net.isDown = true
  move(0, [7, 7])
  await later()
  move(3, [9, 9])
  await later()
  assert.deepEqual([asked.length, status.at(-1), now().pending], [2, 'failed', [0, 2]])
  legs.dismiss()
  assert.equal(status.at(-1), null)
  net.isDown = false
  legs.retry()
  await later()
  assert.deepEqual([asked.length, status.at(-1), now().pending], [4, null, undefined])
})
test('legs that were waiting when the project was closed are asked for when it opens', async () => {
  const { store, asked, now } = setUp()
  store.open({ ...store.get(), features: { ...store.get().features, r: { ...route, pending: [1] } } })
  await later()
  assert.deepEqual([asked, now().pending], [['0,1 1,1'], undefined])
})
test('stops along the streets join once the streets are known', async () => {
  const { store, net, now } = setUp()
  let answer = () => {}
  net.wait = new Promise<void>((resolve) => { answer = resolve })
  let id = ''
  store.edit('Draw transit route', (draft) => {
    draft.features.r = { ...route, path: [[0, 0], [0.01, 0.01]], waypoints: [0, 1], pending: [0] }
    // One where the streets run, and one on the straight line drawn meanwhile.
    draft.features.corner = { type: 'point', id: 'corner', name: 'Corner', at: [0, 0.005], role: 'stop' }
    draft.features.chord = { type: 'point', id: 'chord', name: 'Chord', at: [0.005, 0.005], role: 'stop' }
    draft.order.push('corner', 'chord')
    id = makeTransitRoute(draft, 'r')!
  })
  answer()
  await later()
  assert.equal(now().pending, undefined)
  assert.deepEqual(store.get().transitRoutes[id]!.directions.map(({ patterns }) => patterns[0]!.stopIds), [['corner'], ['corner']])
})
test('a street answer that moves a shared point asks again for the leg beside it', async () => {
  const sample = sampleProject()
  const store = createProjectStore({ ...sample, features: { ...sample.features, r: { ...route, pending: [0, 1] } }, order: ['r', ...sample.order] })
  const snapTo = ([x, y]: LngLat): LngLat => (y === 1 ? [x, 1.0001] : [x, y])
  followProject(followLegs(async (from, to) => [snapTo(from), snapTo(to)], () => {}), store)
  await later()
  await later()
  const now = store.get().features.r as RouteFeature
  assert.deepEqual([now.pending, now.path], [undefined, [[0, 0], [0, 1.0001], [1, 1.0001], [2, 1]]])
})
