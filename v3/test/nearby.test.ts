import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import type { AreaInput } from '../src/data/near.ts'
import type { Counts } from '../src/engines/people.ts'
import type { Reply, Request } from '../src/worker/host.ts'
import { sampleProject } from './fixtures/sample.ts'

/** Stands in for the worker, and answers only when a test says so. */
const asked: { id: number; job: string; input: unknown }[] = []
let answerTo: (event: { data: Reply }) => void = () => {}
Object.assign(globalThis, { BUILD: 'test' })
Object.defineProperty(globalThis, 'Worker', { value: class {
  addEventListener(type: string, listener: typeof answerTo) { if (type === 'message') answerTo = listener }
  postMessage(message: Request) { if ('job' in message) asked.push(message); else answerTo({ data: { id: message.cancel, heard: true } }) }
} })
mock.timers.enable({ apis: ['setTimeout'] })
const { followNearby, nearby, retryNearby } = await import('../src/nearby.ts')
const { store } = await import('../src/session.ts')
const { select } = await import('../src/view.ts')
followNearby()

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
/** Answers the newest question, which must be this one. */
const answer = async (job: string, output: unknown) => {
  const last = asked.at(-1)!
  assert.equal(last.job, job)
  answerTo({ data: { id: last.id, output } })
  await settle()
}
const wait = async (ms: number) => { mock.timers.tick(ms); await settle() }
const area = (size: number) => ({ parts: [[[[0, 0], [size, 0], [size, size], [0, 0]]]], streets: [], streetsFrom: null, isFar: false })
const counts = (residents: number): Counts => ({ residents: { value: residents, years: [2024], areas: 1 }, jobs: { value: 1, years: [2024], areas: 1 } })
const setMinutes = (minutes: number) => store.edit('Set', (draft) => { draft.features.site = { type: 'point', id: 'site', name: 'Site', at: [0, 0], role: null, near: { along: 'streets', minutes } } })

beforeEach(async () => {
  select([])
  asked.length = 0
  store.open(sampleProject())
  setMinutes(5)
  select(['site'])
  await settle()
})

test('an area stays while its figures take longer', async () => {
  await answer('findArea', area(1))
  assert.deepEqual(nearby.get().parts, area(1).parts)
  await wait(1000)
  assert.deepEqual(nearby.get().parts, area(1).parts)
  assert.equal(nearby.get().isWaiting, true)
  await answer('countIn', counts(10))
  const { parts, counts: found, isWaiting } = nearby.get()
  assert.deepEqual(parts, area(1).parts)
  assert.equal(found!.residents.value, 10)
  assert.equal(isWaiting, false)
})
test('an area and figures of an earlier question go when the next takes long', async () => {
  await answer('findArea', area(1))
  await answer('countIn', counts(10))
  setMinutes(10)
  await wait(100)
  assert.equal(nearby.get().counts!.residents.value, 10)
  await wait(1000)
  assert.equal(nearby.get().parts, null)
  assert.equal(nearby.get().counts, null)
  await answer('findArea', area(2))
  await answer('countIn', counts(20))
  assert.deepEqual(nearby.get().parts, area(2).parts)
  assert.equal(nearby.get().counts!.residents.value, 20)
})
test('trying again clears the warning when it takes long', async () => {
  await answer('findArea', null)
  assert.equal(nearby.get().problem, 'failed')
  assert.equal(nearby.get().isWaiting, false)
  retryNearby()
  await wait(1000)
  assert.equal(nearby.get().problem, null)
  await answer('findArea', area(1))
  await answer('countIn', counts(10))
  assert.deepEqual(nearby.get().parts, area(1).parts)
})
test('leaving a point and coming back starts over', async () => {
  await answer('findArea', area(1))
  select([])
  assert.equal(nearby.get().parts, null)
  select(['site'])
  await settle()
  await wait(1000)
  assert.equal(nearby.get().isWaiting, true)
  await answer('findArea', area(1))
  await answer('countIn', counts(10))
  assert.deepEqual(nearby.get().parts, area(1).parts)
})
test('a circle does not pass for a walk that is asked for again', async () => {
  await answer('findArea', area(1))
  await answer('countIn', counts(10))
  store.edit('Set', (draft) => { draft.features.site = { type: 'point', id: 'site', name: 'Site', at: [0, 0], role: null, near: { along: 'straight', miles: 1 } } })
  assert.equal(nearby.get().parts![0]![0]!.length, 65)
  setMinutes(5)
  await wait(1000)
  assert.equal(nearby.get().parts, null)
})
test('several points are one question, with those of one distance together', async () => {
  store.edit('Set', (draft) => {
    draft.features.site!.name = 'Same'
    draft.features['note-point'] = { type: 'point', id: 'note-point', name: 'Other', at: [1, 1], role: null, near: { along: 'streets', minutes: 5 } }
  })
  select(['site', 'note-point', 's-york'])
  await wait(200)
  const { straight, walks } = asked.at(-1)!.input as AreaInput
  assert.deepEqual(walks.map(({ places }) => places.map(({ at }) => at)), [[[0, 0], [1, 1]]])
  assert.deepEqual(straight.map(({ miles }) => miles), [store.get().study.near.bus.miles])
  await answer('findArea', { ...area(1), isFar: true })
  await answer('countIn', counts(10))
  assert.deepEqual([nearby.get().ids, nearby.get().problem, nearby.get().counts!.residents.value], [['site', 'note-point', 's-york'], 'far', 10])
  retryNearby()
  await answer('findArea', 'tooLarge')
  assert.deepEqual([nearby.get().problem, nearby.get().parts, nearby.get().isWaiting], ['tooLarge', null, false])
  select(['site', 'downtown'])
  assert.deepEqual(nearby.get().ids, [])
})
