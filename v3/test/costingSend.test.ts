// What was changed and drawn here goes to the costing tool, and shows in the original once that has taken it.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { database, LINK, linkAt, LINKED, made, PAIR, published, put, settled } from './fixtures/costingPair.ts'
import { costingLink, followCosting, linkState, look, updateFromCosting } from '../src/costingLink.ts'
import { handoffOf, sendToPair } from '../src/costingTool.ts'
import { addFeature } from '../src/project/add.ts'
import { removeItems } from '../src/project/arrange.ts'
import { brokenLinks } from '../src/project/check.ts'
import { drawnMark } from '../src/project/costingChanges.ts'
import { LINK_VERSION, type AppliedRoute, type LinkChanges } from '../src/project/costingRecord.ts'
import { newProject } from '../src/project/create.ts'
import { readProject } from '../src/project/open.ts'
import { feedKey, isFeed, membershipOf, routeKey } from '../src/project/routes.ts'
import { makeTransitRoute, patternsOf } from '../src/project/transit.ts'
import type { Id, LineFeature, PointFeature, TransitRoute } from '../src/project/types.ts'
import { openNew, store } from '../src/session.ts'
import { copyFeedRoute } from '../src/ui/feedActions.ts'

/** The tab that the costing tool opens in. */
const tab = { location: { href: 'about:blank' }, focus: () => {}, close: () => {} }
Object.assign(globalThis, { open: () => tab })
const stop = followCosting()
after(stop)

const ROUTE = 'proposed-10'
const point = (id: Id) => store.get().features[id] as PointFeature
const stopNamed = (route: TransitRoute, name: string) => patternsOf(route).flatMap(({ stopIds }) => stopIds).find((id) => point(id).name === name)!
const sideId = (name: 'existing' | 'proposed') => store.get().costing![name]!.layerId!
const rowOf = (id: string) => linkState(store.get())!.sides!.find(({ name }) => name === 'proposed')!.rows.find(({ routeId }) => routeId === id)!
const sentAt = (id: string) => database.get<LinkChanges>('changes', id)

/** Opens the pair and copies its transit route 10. */
async function withCopy(id: string): Promise<TransitRoute> {
  await put(id, LINKED, published())
  await openNew(await made(id))
  await settled()
  await copyFeedRoute(sideId('proposed'), ROUTE)
  await settled()
  return Object.values(store.get().transitRoutes)[0]!
}
/** What the costing tool leaves once it has taken something, with its new state. */
async function take(id: string, applied: AppliedRoute[]): Promise<void> {
  const next = published()
  const route = next.proposed!.routes.find((one) => one.id === ROUTE)!
  route.marks.line = 'another'
  next.proposed!.stops['new-stop'] = [`s:${ROUTE}:made`]
  await put(id, { ...(await linkAt(id))!, applied }, next)
  await database.write([{ store: 'changes', key: id, remove: true }])
  await look()
}

test('a copy as it came has nothing to send, and knows what it stands for', async () => {
  const copy = await withCopy('same')
  assert.deepEqual([copy.replaces, brokenLinks(store.get())], [[routeKey(sideId('proposed'), ROUTE)], []])
  const { patterns, stops } = copy.copied!
  assert.deepEqual(Object.values(patterns).flatMap(({ ids }) => ids).sort(), PAIR.proposed!.routes[0]!.patterns.map(({ id }) => id).sort())
  for (const stop of Object.values(stops)) assert.deepEqual(stop.records, PAIR.proposed!.stops[stop.id])
  const state = linkState(store.get())!
  assert.deepEqual([state.canSend, state.canUpdate, state.isWaiting, rowOf(ROUTE).changes], [false, false, false, []])
  assert.deepEqual(readProject(structuredClone(store.get())), store.get())
})

test('what was moved, renamed, added, removed and drawn otherwise is sent whole, and named in the row', async () => {
  const copy = await withCopy('send')
  const [moved, removed] = [stopNamed(copy, 'Center'), stopNamed(copy, 'Main & 25th')]
  const [pattern] = patternsOf(copy)
  const isOnly = patternsOf(copy).filter(({ path }) => path.featureId === pattern!.path.featureId).length
  let added: Id = ''
  store.edit('Change', (draft) => {
    const own = draft.transitRoutes[copy.id]!
    const center = draft.features[moved] as PointFeature
    center.at = [-105.0004, 39.7148]
    center.name = 'Center Plaza'
    added = addFeature(draft, { type: 'point', role: 'stop', at: [-105, 39.7], name: 'Main & 5th', stopCode: '' })
    for (const { patterns } of own.directions) for (const one of patterns) one.stopIds = one.stopIds.filter((id) => id !== removed)
    own.directions[0]!.patterns[0]!.stopIds.push(added)
    const drawing = draft.features[pattern!.path.featureId] as LineFeature
    drawing.path.splice(1, 0, [-105.001, 39.73])
  })
  assert.deepEqual(rowOf(ROUTE).changes, ['line', 'moved', 'renamed', 'added', 'gone'])
  assert.deepEqual([rowOf(ROUTE).from, linkState(store.get())!.isWaiting], [copy.id, true])

  await sendToPair(store.get())
  assert.equal(tab.location.href, '/transit-costing-tool/#changes=send')
  const { version, existing, proposed } = (await sentAt('send'))!
  assert.deepEqual([version, existing, proposed!.feed, proposed!.drawn], [LINK_VERSION, null, null, []])
  const [route] = proposed!.routes
  assert.deepEqual([route!.id, route!.from, route!.number, route!.patterns.length], [ROUTE, copy.id, '10', 2])
  const first = route!.patterns[0]!
  assert.ok(first.line && first.line.length > 2)
  assert.equal(route!.patterns.filter(({ line }) => line).length, isOnly)
  assert.deepEqual(first.stops.map(({ name, isNew, isMoved, isRenamed }) => [name, isNew, isMoved, isRenamed]).filter(([, ...flags]) => flags.some(Boolean)), [['Center Plaza', false, true, true], ['Main & 5th', true, false, false]])
  assert.deepEqual(first.gone, [{ name: 'Main & 25th', records: [`s:${ROUTE}:proposed-10-stop-1`] }])
  assert.ok(first.stops.every(({ mi }, i) => !i || mi > first.stops[i - 1]!.mi))
  assert.deepEqual(first.stops.find(({ id }) => id === added)!.records, [])

  // The costing tool has taken it. The original shows again, and undo brings the copy back.
  await take('send', [{ route: ROUTE, from: copy.id, mark: route!.mark, stops: {} }])
  assert.deepEqual([rowOf(ROUTE).changes, rowOf(ROUTE).line, linkState(store.get())!.canUpdate, linkState(store.get())!.canSend], [[], 'changed', true, false])
  await updateFromCosting()
  await settled()
  assert.deepEqual([store.get().transitRoutes, Object.values(store.get().features).length, membershipOf(store.get(), routeKey(sideId('proposed'), ROUTE)), brokenLinks(store.get())], [{}, 0, 'proposed', []])
  const link = (await linkAt('send'))!
  assert.deepEqual([link.applied, link.taken!.proposed![ROUTE]!.line], [undefined, 'another'])
  store.undo()
  assert.ok(store.get().transitRoutes[copy.id])
})

test('a copy whose schedule was changed here stays, and has nothing left to send', async () => {
  const copy = await withCopy('stays')
  let added: Id = ''
  store.edit('Change', (draft) => {
    const own = draft.transitRoutes[copy.id]!
    own.schedule = { ...own.schedule, weekday: [{ from: 360, to: 1320, everyMin: 10 }] }
    added = addFeature(draft, { type: 'point', role: 'stop', at: [-105, 39.7], name: 'Main & 5th' })
    own.directions[0]!.patterns[0]!.stopIds.push(added)
  })
  const { mark } = linkState(store.get())!.changes.proposed!.routes[0]!
  await take('stays', [{ route: ROUTE, from: copy.id, mark, stops: { [added]: `s:${ROUTE}:made` } }])
  await updateFromCosting()
  await settled()
  const own = store.get().transitRoutes[copy.id]!
  assert.deepEqual([own.schedule.weekday, own.copied!.stops[added]!.id, linkState(store.get())!.canSend], [[{ from: 360, to: 1320, everyMin: 10 }], 'new-stop', false])
  // From then on, that stop is one of theirs.
  store.edit('Move', (draft) => { (draft.features[added] as PointFeature).at = [-105, 39.701] })
  const [stop] = linkState(store.get())!.changes.proposed!.routes[0]!.patterns[0]!.stops.filter(({ isMoved }) => isMoved)
  assert.deepEqual([stop!.isNew, stop!.records], [false, [`s:${ROUTE}:made`]])
})

test('one that was changed again after it was sent stays with all that differs', async () => {
  const copy = await withCopy('again')
  const center = stopNamed(copy, 'Center')
  store.edit('Move', (draft) => { (draft.features[center] as PointFeature).at = [-105.0004, 39.7148] })
  const { mark } = linkState(store.get())!.changes.proposed!.routes[0]!
  store.edit('Move', (draft) => { (draft.features[center] as PointFeature).at = [-105.0006, 39.7148] })
  await take('again', [{ route: ROUTE, from: copy.id, mark, stops: {} }])
  await updateFromCosting()
  await settled()
  assert.deepEqual([rowOf(ROUTE).changes, (await linkAt('again'))!.applied], [['moved'], undefined])
})

test('what was undone in the costing tool after it was taken stays here, to be sent again', async () => {
  const copy = await withCopy('undone')
  const center = stopNamed(copy, 'Center')
  store.edit('Move', (draft) => { (draft.features[center] as PointFeature).at = [-105.0004, 39.7148] })
  const { mark } = linkState(store.get())!.changes.proposed!.routes[0]!
  await take('undone', [{ route: ROUTE, from: copy.id, mark, stops: {}, line: 'another' }])
  assert.deepEqual([rowOf(ROUTE).changes, linkState(store.get())!.canSend], [[], false])
  await put('undone', (await linkAt('undone'))!, published())
  await look()
  const state = linkState(store.get())!
  assert.deepEqual([rowOf(ROUTE).changes, state.canSend, state.canUpdate], [['moved'], true, false])
  await updateFromCosting()
  assert.ok(store.get().transitRoutes[copy.id])
})

const drawIn = (name: string, north: number) => {
  let id: Id = ''
  store.edit('Draw', (draft) => {
    const line = addFeature(draft, { type: 'line', path: [[-105.05, north], [-104.95, north]], name })
    const stops = [-105.05, -105, -104.95].map((lng, i) => addFeature(draft, { type: 'point', role: 'stop', at: [lng, north], name: `${name} ${i}`, stopCode: `${name[0]}${i}`, ...(i === 1 && { riders: { weekday: 40 } }) }))
    id = makeTransitRoute(draft, line)!
    for (const pattern of patternsOf(draft.transitRoutes[id]!)) pattern.stopIds = [...stops]
    Object.assign(draft.transitRoutes[id]!, { name, number: '10' })
  })
  return id
}

test('a transit route that the costing tool does not have is sent as a feed', async () => {
  await put('drawn', LINKED, published())
  await openNew(await made('drawn'))
  await settled()
  const id = drawIn('Airport', 39.7)
  const row = rowOf(id)
  assert.deepEqual([row.line, row.from, linkState(store.get())!.canSend, linkState(store.get())!.isWaiting], ['notThere', id, true, false])
  await sendToPair(store.get())
  const { existing, proposed } = (await sentAt('drawn'))!
  assert.deepEqual([existing, proposed!.routes, proposed!.drawn.map(({ id: routeId, from, name }) => [routeId, from, name])], [null, [], [['10', id, 'Airport']]])
  assert.ok(proposed!.feed!.byteLength > 500)
  // In both networks, it is for both sides.
  store.edit('Both', (draft) => { draft.transitRoutes[id]!.network = 'both' })
  assert.deepEqual(['existing' as const, 'proposed' as const].map((name) => linkState(store.get())!.changes[name]!.drawn.length), [1, 1])
})

test('a project that was handed over is linked, and its first update brings the pair in place of what was drawn', async () => {
  await openNew(newProject('Study'))
  await settled()
  const [id, other] = [drawIn('Main', 39.715), drawIn('Hill', 39.73)]
  store.edit('Counts', (draft) => { Object.assign(draft.transitRoutes[id]!, { riders: { weekday: 900 }, network: 'both' }) })
  const handoff = await handoffOf(store.get(), [store.get().transitRoutes[id]!, store.get().transitRoutes[other]!])
  assert.deepEqual([handoff.analysis, handoff.routes!.map((route) => [route.id, route.from])], [{ id: store.get().id, name: 'Study' }, [['10', id], ['10-2', other]]])
  assert.equal(handoff.routes![0]!.mark, drawnMark(store.get(), store.get().transitRoutes[id]!))

  // The costing tool has imported the first of them, and made the link.
  const what = { ...published(), existing: null }
  await put('handed', { ...LINKED, analysis: handoff.analysis!, existing: null, applied: [{ route: ROUTE, from: id, mark: handoff.routes![0]!.mark, stops: {} }] }, what)
  await look()
  const state = linkState(store.get())!
  assert.deepEqual([state.isFirst, state.canUpdate, state.canSend, state.sides!.map(({ rows }) => rows.map(({ line }) => line))], [true, true, false, [['new', 'locations']]])
  // It has a link, so another one is not asked for.
  assert.equal((await handoffOf(store.get(), [store.get().transitRoutes[other]!])).analysis, undefined)

  await updateFromCosting()
  await settled()
  const project = store.get()
  const layer = project.layers[project.costing!.proposed!.layerId!]!
  assert.ok(isFeed(layer))
  assert.deepEqual([Object.keys(project.transitRoutes), layer.source.riders!.routes, membershipOf(project, routeKey(layer.id, ROUTE))], [[other], { [ROUTE]: { weekday: 900 } }, 'both'])
  // The stop in the middle of what was drawn is where Center is.
  assert.deepEqual(Object.values(layer.source.riders!.stops), [{ weekday: 40 }])
  assert.deepEqual([(await linkAt('handed'))!.applied, project.name], [undefined, 'Study'])

  // Undone, it is as it was: linked, and to be updated.
  store.undo()
  await settled()
  await settled()
  assert.deepEqual([!!store.get().transitRoutes[id], store.get().costing, linkState(store.get())!.canUpdate], [true, undefined, true])
  store.redo()
  await settled()
  assert.deepEqual([(await linkAt('handed'))!.taken?.proposed?.[ROUTE]?.number, costingLink.get().linkId], ['10', 'handed'])

  // Deleting what was brought unlinks it.
  store.edit('Delete', (draft) => { removeItems(draft, [layer.id]) })
  await settled()
  assert.deepEqual([await linkAt('handed'), linkState(store.get())], [undefined, null])
})

test('results and pairs go on with the transit route that takes the place of another', async () => {
  const copy = await withCopy('results')
  const key = routeKey(sideId('proposed'), ROUTE)
  const center = stopNamed(copy, 'Center')
  store.edit('Ask', (draft) => {
    draft.results['r'] = { id: 'r', kind: 'cost', name: 'Cost', inputs: { routes: [copy.id] }, inputsHash: '', output: null }
    draft.order.unshift('r')
    draft.study.pairs = { [copy.id]: null }
    ;(draft.features[center] as PointFeature).name = 'Center Plaza'
  })
  const { mark } = linkState(store.get())!.changes.proposed!.routes[0]!
  await take('results', [{ route: ROUTE, from: copy.id, mark, stops: {} }])
  await updateFromCosting()
  const { results, study } = store.get()
  assert.deepEqual([results['r']!.inputs, study.pairs, feedKey(key)!.id], [{ routes: [key] }, { [key]: null }, ROUTE])
})

/** What the costing tool's tests go by, with the ids and fingerprints of one run named. */
test('what is sent is as both repositories have it', async () => {
  const copy = await withCopy('sample')
  const [south, north] = patternsOf(copy)
  const names = new Map<string, string>([[copy.id, 'copy-10']])
  store.edit('Change', (draft) => {
    const own = draft.transitRoutes[copy.id]!
    const [center] = [stopNamed({ ...copy, directions: [copy.directions[0]!] }, 'Center')]
    Object.assign(draft.features[center]!, { at: [-105.0004, 39.7148], name: 'Center Plaza' })
    ;(draft.features[south!.path.featureId] as LineFeature).path.splice(1, 0, [-105.001, 39.73])
    const added = addFeature(draft, { type: 'point', role: 'stop', at: [-105, 39.7], name: 'Main & 5th', stopCode: '1005' })
    const [first, second] = [own.directions[0]!.patterns[0]!, own.directions[1]!.patterns[0]!]
    first.stopIds = [...first.stopIds.filter((id) => draft.features[id]!.name !== 'Main & 25th'), added]
    second.stopIds = second.stopIds.filter((id) => draft.features[id]!.name !== 'Center')
  })
  assert.equal(north!.stopIds.length, 3)
  names.set(drawIn('Airport', 39.7), 'drawn-airport')
  await sendToPair(store.get())
  const sent = (await sentAt('sample'))!
  const { feed, ...side } = sent.proposed!
  const known = (value: unknown, key = ''): unknown => key === 'mark' ? 'mark' : typeof value === 'number' ? Number(value.toFixed(4))
    : typeof value === 'string' ? names.get(value) ?? value : Array.isArray(value) ? value.map((one) => known(one)) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, one]) => [name, known(one, name)])) : value
  side.routes[0]!.patterns.forEach(({ stops }, i) => stops.forEach(({ id }, n) => { if (!names.has(id)) names.set(id, `point-${i}-${n}`) }))
  const texts = Object.fromEntries(Object.entries(unzipSync(new Uint8Array(feed!))).map(([name, data]) => [name, strFromU8(data)]))
  const now = { ...known({ ...sent, id: 'sent-1' }) as object, proposed: { ...known(side) as object, feed: texts } }
  const file = new URL('fixtures/costing-link/changes.json', import.meta.url)
  if (!existsSync(file)) writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`)
  const before = JSON.parse(readFileSync(file, 'utf8')) as typeof now
  // Its dates are those of the day it was made.
  for (const { proposed: { feed: own } } of [now, before]) for (const name of ['calendar.txt', 'feed_info.txt', 'agency.txt']) delete own[name]
  assert.deepEqual(now, before)
})
