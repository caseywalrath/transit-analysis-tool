import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import type { CoverageQuestion } from '../src/data/answers.ts'
import type { AdaAreaResult, CoverageResult, DemandResult, Id, Project, TimesResult } from '../src/project/types.ts'
import type { Reply, Request } from '../src/worker/host.ts'
import { sampleProject } from './fixtures/sample.ts'

/** Stands in for the worker, and answers only when a test says so. */
const asked: { id: number; job: string; input: unknown }[] = []
const cancelled: number[] = []
let answerTo: (event: { data: Reply }) => void = () => {}
Object.assign(globalThis, { BUILD: 'test' })
Object.defineProperty(globalThis, 'Worker', { value: class {
  addEventListener(type: string, listener: typeof answerTo) { if (type === 'message') answerTo = listener }
  postMessage(message: Request) { if ('job' in message) asked.push(message); else { cancelled.push(message.cancel); answerTo({ data: { id: message.cancel, heard: true } }) } }
} })
/** What the tab keeps through reloads. */
const tabValues = new Map<string, string>()
Object.defineProperty(globalThis, 'sessionStorage', { value: { getItem: (name: string) => tabValues.get(name) ?? null, setItem: (name: string, value: string) => tabValues.set(name, value), removeItem: (name: string) => tabValues.delete(name) } })
mock.timers.enable({ apis: ['setTimeout'] })
let now = 0
mock.method(performance, 'now', () => now)
const { addResult, followResults, isLarge, results, resultToBe, runResult, showAs, stopResult, wideOf } = await import('../src/results.ts')
const { store } = await import('../src/session.ts')
const { select } = await import('../src/view.ts')
const { duplicateItems } = await import('../src/project/duplicate.ts')
const { removeItems, setHidden } = await import('../src/project/arrange.ts')
const { feeds } = await import('../src/feeds.ts')
const { manyHexagons } = await import('../src/project/geography.ts')
const { brokenLinks } = await import('../src/project/check.ts')
const tab = Object.assign(new EventTarget(), { hidden: false })
Object.defineProperty(globalThis, 'document', { value: tab, configurable: true })
followResults()

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
const wait = async (ms: number) => { now += ms; mock.timers.tick(ms); await settle() }
const last = () => asked.at(-1)!
const answer = async (output: unknown, { id } = last()) => {
  answerTo({ data: { id, output } })
  await settle()
}
const figure = (value: number) => ({ value, years: [2024], areas: 1 })
const found = (residents: number) => ({ output: { parts: [[], [], [], [], []], groups: [], whole: null, near: [{ residents: figure(residents), jobs: figure(1) }], routes: {}, streetsFrom: null, far: [] } })
const get = (id: Id) => store.get().results[id] as CoverageResult
const residents = (id: Id) => get(id).output?.near[0]!.residents.value
const setTime = (id: Id, time: string) => store.edit('Set time', ({ results: all }) => { (all[id] as CoverageResult).inputs.time = time })

let id = ''
beforeEach(async () => {
  select([])
  store.open(sampleProject())
  await settle()
  asked.length = cancelled.length = 0
  id = addResult('coverage')!
  select([id])
  await settle()
})

test('a new result is worked out by itself, which is not a step to undo', async () => {
  assert.deepEqual([asked.length, last().job], [1, 'coverage'])
  assert.deepEqual([...results.get().stale], [id])
  await answer(found(10))
  assert.equal(residents(id), 10)
  assert.equal(results.get().stale.size, 0)
  assert.equal(store.undoLabel(), 'Add service levels')
  assert.equal(asked.length, 1)
  store.undo()
  assert.deepEqual(Object.keys(store.get().results), [])
})

test('names are told apart', () => {
  assert.equal(get(id).name, 'Service Levels')
  assert.equal(get(addResult('coverage')!).name, 'Service Levels 2')
})

test('it shows that it is working only when that takes a moment', async () => {
  assert.equal(results.get().working, null)
  await wait(500)
  assert.equal(results.get().working, id)
  await answer(found(10))
  assert.equal(results.get().working, null)
})

test('a changed input makes it out of date, and the old answer stays until the new one is there', async () => {
  await answer(found(10))
  setTime(id, 'AM peak')
  await settle()
  assert.deepEqual([[...results.get().stale], residents(id), asked.length], [[id], 10, 2])
  await answer(found(5))
  assert.deepEqual([results.get().stale.size, residents(id)], [0, 5])
  store.undo()
  await settle()
  assert.equal(get(id).inputs.time, 'Midday')
  // The answer that belonged to them comes back too.
  assert.deepEqual([results.get().stale.size, residents(id), asked.length], [0, 10, 2])
})

test('while something keeps changing, answers on the way are shown', async () => {
  setTime(id, 'PM peak')
  setTime(id, 'Evening')
  await settle()
  assert.deepEqual([asked.length, cancelled.length], [1, 0])
  await answer(found(10))
  assert.equal(residents(id), 10)
  assert.deepEqual([asked.length, [...results.get().stale]], [2, [id]])
  assert.deepEqual((last().input as CoverageQuestion).transit.drawn.length > 0, true)
})

test('one that takes long gives way to a newer question', async () => {
  setTime(id, 'PM peak')
  await wait(4000)
  assert.deepEqual([cancelled.length, asked.length], [1, 2])
})

test('one that was stopped stays out of date until it is wanted or changes', async () => {
  await answer(found(10))
  setTime(id, 'AM peak')
  await settle()
  stopResult(id)
  await settle()
  assert.deepEqual([[...results.get().waiting], residents(id), asked.length, cancelled.length], [[id], 10, 2, 1])
  store.edit('Rename', (draft) => { draft.name = 'Other' })
  await settle()
  assert.equal(asked.length, 2)
  runResult(id)
  await answer(found(5))
  assert.deepEqual([results.get().waiting.size, residents(id), asked.length], [0, 5, 3])
})

test('one that takes long waits once that is known, and one that turns out quick does not', async () => {
  await wait(6000)
  await answer(found(1))
  setTime(id, 'AM peak')
  await settle()
  // The first time also downloads.
  assert.deepEqual([asked.length, results.get().waiting.size], [2, 0])
  await wait(6000)
  await answer(found(2))
  setTime(id, 'PM peak')
  await settle()
  assert.deepEqual([asked.length, [...results.get().waiting], residents(id)], [2, [id], 2])
  runResult(id)
  await answer(found(3))
  assert.deepEqual([asked.length, results.get().waiting.size, residents(id)], [3, 0, 3])
  setTime(id, 'Evening')
  await settle()
  assert.equal(asked.length, 4)
})

test('jobs within reach of a region wait from the start, and change without starting over', async () => {
  await answer(found(1))
  const times = addResult('times')!
  select([times])
  await settle()
  const minutes = (value: number) => store.edit('Set minutes', ({ results: all }) => { (all[times] as TimesResult).inputs.minutes = value })
  minutes(30)
  await settle()
  assert.deepEqual([asked.length, [...results.get().waiting]], [1, [times]])
  runResult(times)
  await settle()
  minutes(60)
  await settle()
  // It was for the question before.
  assert.deepEqual([asked.length, cancelled.length, [...results.get().waiting]], [2, 1, [times]])
  runResult(times)
  await wait(1000)
  await answer({ output: null })
  minutes(45)
  await settle()
  // Quick enough to follow along.
  assert.deepEqual([asked.length, results.get().waiting.size], [4, 0])
})

test('a failure is said and not tried again by itself', async () => {
  await answer({ problem: 'failed' })
  assert.deepEqual([results.get().problems, asked.length], [{ [id]: 'failed' }, 1])
  setTime(id, 'AM peak')
  await settle()
  assert.deepEqual([results.get().problems, asked.length], [{}, 2])
  await answer(found(1))
  // Some figures of an answer can be missing too.
  runResult(id)
  await settle()
  assert.equal(asked.length, 3)
})

test('hidden ones wait until they are shown or selected, and the selected one goes first', async () => {
  await answer(found(10))
  const second = addResult('coverage')!
  store.edit('Hide', (draft) => setHidden(draft, [id, second], true))
  await answer(found(20))
  setTime(id, 'AM peak')
  // Another question, or the answer to one would be that of both.
  setTime(second, 'PM peak')
  select([])
  await settle()
  const [before, stopped] = [asked.length, cancelled.length]
  store.edit('Show', (draft) => setHidden(draft, [second], false))
  await settle()
  assert.equal(asked.length, before + 1)
  select([id])
  await settle()
  assert.deepEqual([asked.length, cancelled.length], [before + 2, stopped + 1])
  await answer(found(1))
  assert.equal(residents(id), 1)
  await answer(found(2))
  assert.equal(residents(second), 2)
})

test('nothing is worked out again when a project is opened or a result copied', async () => {
  await answer(found(10))
  const saved = structuredClone(store.get())
  store.open(sampleProject())
  store.open(saved)
  await settle()
  assert.deepEqual([asked.length, results.get().stale.size], [1, 0])
  let copies: Id[] = []
  store.edit('Duplicate', (draft) => { copies = duplicateItems(draft, [id], [0, 0]) })
  await settle()
  assert.deepEqual([get(copies[0]!).name, residents(copies[0]!), asked.length], ['Service Levels copy', 10, 1])
})

test('a result forgets what is deleted, and goes with the last thing it was about', async () => {
  const routes = Object.keys(store.get().transitRoutes)
  assert.ok(routes.length > 1)
  store.edit('Set', ({ results: all, features }) => {
    const { inputs } = all[id] as CoverageResult
    inputs.routes = [routes[0]!]
    inputs.areaId = Object.values(features).find(({ type }) => type === 'polygon')!.id
  })
  const { areaId } = get(id).inputs
  store.edit('Delete', (draft) => removeItems(draft, [areaId!]))
  assert.equal(get(id).inputs.areaId, undefined)
  store.edit('Delete', (draft) => removeItems(draft, [routes[0]!]))
  assert.equal(get(id), undefined)
  assert.ok(!store.get().order.includes(id))
  store.undo()
  assert.deepEqual(get(id).inputs.routes, [routes[0]])
  assert.deepEqual(brokenLinks(store.get()), [])
  const broken = structuredClone(store.get()) as Project
  delete broken.transitRoutes[routes[0]!]
  assert.ok(brokenLinks(broken).some((text) => text.includes(id)))
})

test('with nothing chosen there is no answer', async () => {
  await answer(found(10))
  store.edit('Set', ({ results: all }) => { (all[id] as CoverageResult).inputs.routes = [] })
  await settle()
  assert.deepEqual([get(id).output, results.get().stale.size, asked.length], [null, 0, 1])
})

test('going back to a setting shows its answer without working it out again', async () => {
  await answer(found(10))
  setTime(id, 'AM peak')
  await settle()
  await answer(found(5))
  setTime(id, 'Midday')
  await settle()
  assert.deepEqual([residents(id), results.get().stale.size, asked.length], [10, 0, 2])
  const same = addResult('coverage')!
  await settle()
  assert.deepEqual([residents(same), asked.length], [10, 2])
  // Unless someone asks for it.
  runResult(id)
  await settle()
  assert.equal(asked.length, 3)
})

test('an answer that lacks a download is not kept', async () => {
  const { output } = found(10)
  await answer({ output: { ...output, near: [{ residents: figure(10), jobs: { value: null, problem: 'failed' } }] } })
  setTime(id, 'AM peak')
  await settle()
  await answer(found(5))
  setTime(id, 'Midday')
  await settle()
  assert.equal(asked.length, 3)
})

test('in the background a tab finishes what it does and starts nothing new, until it shows again', async () => {
  tab.hidden = true
  await answer(found(10))
  assert.equal(residents(id), 10)
  setTime(id, 'AM peak')
  await settle()
  assert.equal(asked.length, 1)
  assert.deepEqual([[...results.get().stale], results.get().waiting.size], [[id], 0])
  runResult(id)
  await settle()
  assert.equal(asked.length, 2, 'What someone told it to run goes on')
  await answer(found(20))
  setTime(id, 'PM peak')
  await settle()
  tab.hidden = false
  tab.dispatchEvent(new Event('visibilitychange'))
  await settle()
  assert.equal(asked.length, 3)
})

test('a map of very many hexagons waits for someone to say so, unless larger ones make it lighter', async () => {
  await answer(found(10))
  const square = (degrees: number) => [[[[-112, 40], [-112 + degrees, 40], [-112 + degrees, 40 + degrees], [-112, 40 + degrees], [-112, 40]]]] as [number, number][][][]
  store.edit('Add polygon', (draft) => {
    draft.features.large = { ...Object.values(draft.features).find((one) => one.type === 'polygon')!, id: 'large', parts: square(0.9) } as never
    draft.order.push('large')
  })
  const map = addResult('demand')!
  store.edit('Set area', ({ results: all }) => { (all[map] as DemandResult).inputs = { areaId: 'large' } })
  await settle()
  asked.length = 0
  store.edit('Set geography', ({ results: all }) => { (all[map] as DemandResult).inputs.geography = { kind: 'hex', acres: 96 } })
  await settle()
  assert.deepEqual([asked.length, [...results.get().waiting]], [0, [map]])
  assert.equal(manyHexagons(store.get(), store.get().results[map]!)!.lighter, 192)
  store.edit('Set geography', ({ results: all }) => { (all[map] as DemandResult).inputs.geography = { kind: 'hex', acres: 192 } })
  await settle()
  assert.deepEqual([last().job, results.get().waiting.size], ['demand', 0])
})

test('a map around a large network waits for someone to say so', async () => {
  await answer(found(10))
  const map = addResult('demand')!
  store.edit('Set area', ({ results: all }) => { (all[map] as DemandResult).inputs = {} })
  await settle()
  assert.deepEqual([last().job, results.get().waiting.size], ['demand', 0])
  asked.length = 0
  store.edit('Add points', (draft) => {
    for (let i = 0; i < 400; i++) {
      draft.features[`far${i}`] = { id: `far${i}`, type: 'point', name: '', at: [-112 + (i % 20) * 0.04, 40 + Math.floor(i / 20) * 0.03] } as never
      draft.order.push(`far${i}`)
    }
  })
  await wait(4000)
  assert.deepEqual([asked.length, [...results.get().waiting]], [0, [map]])
  const wide = wideOf(store.get(), store.get().results[map]!)
  // 400 places about 2 miles apart with a mile around each.
  assert.ok(typeof wide === 'number' && wide > 900 && wide < 1400, String(wide))
  runResult(map)
  await settle()
  assert.equal(last().job, 'demand')
  // The same land for a map that is not added yet.
  const toBe = resultToBe(store.get(), ['times', [], null, (inputs) => { (inputs as { measure: string }).measure = 'jobs' }])
  assert.equal(toBe && wideOf(store.get(), toBe), wide)
})

test('service levels and paratransit of a large feed wait for someone to say so', async () => {
  await answer(found(10))
  const stops = Array.from({ length: 400 }, (_, i) => ({ id: String(i), name: '', code: '', at: [-112 + (i % 20) * 0.04, 40 + Math.floor(i / 20) * 0.03], routes: [0] }))
  const opened = { agency: null, range: null, busiest: { weekday: '20260107', saturday: null, sunday: null }, problems: [], routes: [{ id: '1', number: '1', name: '', mode: 'bus', color: null, paths: [] }], stops }
  const feedsNow = feeds.get()
  store.edit('Add feed', (draft) => { draft.layers.wide = { id: 'wide', name: 'Wide', source: { kind: 'feed', fileId: 'wide', dates: opened.busiest } } as never; draft.order.push('wide') })
  feeds.set({ opened: { ...feedsNow.opened, wide: opened as never } })
  for (const kind of ['coverage', 'paratransit', 'adaArea'] as const) {
    const made = resultToBe(store.get(), [kind, [], null, (inputs) => { if (kind === 'coverage') Object.assign(inputs, { near: { bus: { along: 'straight', miles: 0.5 } } }) }])!
    const wide = wideOf(store.get(), made)
    assert.ok(typeof wide === 'number' && wide > 150, `${kind} ${wide}`)
    assert.equal(isLarge(store.get(), made), true)
  }
  feeds.set(feedsNow)
  store.undo()
})

test('closing Add while a count file waits for a feed prevents a late edit', async () => {
  await answer(found(10))
  const { adding, receiveFiles, stopAdding } = await import('../src/ui/add/adding.ts')
  const source = { kind: 'feed', fileId: 'late', dates: { weekday: '20260107', saturday: null, sunday: null } }
  store.edit('Add feed', (draft) => { draft.layers.late = { id: 'late', name: 'Late', source } as never; draft.order.push('late') })
  receiveFiles([new File(['Route,Riders\n1,300'], 'riders.csv')])
  await settle()
  assert.equal(last().job, 'openFiles')
  const counts = [{ route: ['1'], stop: [], riders: { weekday: 300 } }]
  await answer({ feeds: [], unread: [], sets: [{ key: '0', name: 'riders', shapes: [], skipped: 0, table: { columns: ['Route', 'Riders'], places: null }, counts }] })
  const delayed = asked.find(({ job }) => job === 'readFeed')
  assert.ok(delayed)
  assert.equal(adding.get().step, 'reading')
  stopAdding()
  const before = store.get().layers
  await answer({ agencyNames: ['Late'], agency: null, range: null, busiest: source.dates, problems: [], routes: [{ id: '1', number: '1', name: '', mode: 'bus', color: null, paths: [] }], stops: [] }, delayed)
  assert.equal(adding.get().step, 'closed')
  assert.deepEqual(store.get().layers, before)
})

test('a map of a feed starts once the feed is read, and waits if that is large', async () => {
  await answer(found(10))
  const source = { kind: 'feed', fileId: 'big', dates: { weekday: '20260107', saturday: null, sunday: null } }
  store.edit('Add feed', (draft) => { draft.layers.big = { id: 'big', name: 'Big', source } as never; draft.order.push('big') })
  const map = addResult('demand')!
  store.edit('Set area', ({ results: all }) => { (all[map] as DemandResult).inputs = { around: ['big:route:1'] } })
  store.edit('Set area', ({ results: all }) => { (all[map] as DemandResult).inputs = {} })
  await settle()
  assert.deepEqual([asked.filter(({ job }) => job === 'demand').length, results.get().waiting.size, asked.some(({ job }) => job === 'readFeed')], [0, 0, true])
  const stops = Array.from({ length: 400 }, (_, i) => ({ id: String(i), name: '', code: '', at: [-112 + (i % 20) * 0.04, 40 + Math.floor(i / 20) * 0.03], routes: [0] }))
  await answer({ agency: null, range: null, busiest: source.dates, problems: [], routes: [{ id: '1', number: '1', name: '', mode: 'bus', color: null, paths: [] }], stops }, asked.find(({ job }) => job === 'readFeed')!)
  assert.deepEqual([asked.filter(({ job }) => job === 'demand').length, [...results.get().waiting]], [0, [map]])
})

test('what a tab crashed on is not started again by itself', async () => {
  await wait(500)
  assert.ok(tabValues.get('mat3:working')!.includes(id))
  await answer(found(10))
  assert.equal(tabValues.has('mat3:working'), false)
  setTime(id, 'PM peak')
  await wait(500)
  // The page of a reloaded tab finds what the crash left, and the project as it was.
  const again = await import(`../src/results.ts?${'again'}`) as typeof import('../src/results.ts')
  asked.length = 0
  again.followResults()
  await settle()
  assert.deepEqual([[...again.results.get().waiting], asked.length], [[id], 0])
  assert.equal(tabValues.has('mat3:working'), false)
  again.runResult(id)
  await settle()
  assert.equal(asked.length, 1)
})

test('another view keeps what is set and the name, and going back shows the answer at once', async () => {
  const own = addResult('adaArea')!
  select([own])
  await settle()
  const now = () => store.get().results[own]!
  await answer({ output: { parts: [], sqMi: 1, counts: { residents: figure(1), jobs: figure(1) }, groups: [], routes: {}, outside: [], bare: [] } })
  const { output } = now()
  assert.match(now().name, /Paratransit Area$/)
  store.edit('Set distance', ({ results: all }) => { (all[own] as AdaAreaResult).inputs.miles = 1.5 })
  await settle()
  const times = () => asked.filter(({ job }) => job === 'adaArea').length
  const before = times()
  store.undo()
  await settle()
  showAs('Show cost', now(), 'paratransit', (result) => { Object.assign(result, { shows: 'cost', who: 'walking' }) })
  await settle()
  assert.deepEqual([now().kind, now().output, /Paratransit Cost$/.test(now().name), last().job], ['paratransit', null, true, 'paratransit'])
  showAs('Show area', now(), 'adaArea', () => {})
  await settle()
  assert.deepEqual([now().kind, now().output, times()], ['adaArea', output, before])
  store.undo()
  await settle()
  assert.equal(now().kind, 'paratransit')
})
