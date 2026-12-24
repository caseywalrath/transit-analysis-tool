// The link with the costing tool. fixtures/costing-link/pair.json is the same file in both repositories: what one app writes, the other reads.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { analyze } from './fixtures/analyze.ts'
import { projectOf, rowsFor, somethingWaits, updateFromCosting, followCosting, costingLink } from '../src/costingLink.ts'
import { brokenLinks } from '../src/project/check.ts'
import { removeItems } from '../src/project/arrange.ts'
import { basisIn, hasBlocks, takenOf } from '../src/project/costing.ts'
import { costingLinkOf, LINK_VERSION, linkRows, publishedLinkOf, type CostingLink, type PublishedLink } from '../src/project/costingRecord.ts'
import { readProject } from '../src/project/open.ts'
import { chosenRoutes, isFeed, routeKey } from '../src/project/routes.ts'
import { isAdjusted, resetSettings } from '../src/project/settings.ts'
import type { Project } from '../src/project/types.ts'
import { deleteSaved, library, openNew, store } from '../src/session.ts'
import { openDatabase } from '../src/storage.ts'
import { resultProblems } from '../src/ui/warnings.ts'

Object.assign(globalThis, { window: globalThis, addEventListener: () => {}, removeEventListener: () => {}, sessionStorage: { getItem: () => null, setItem: () => {} }, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0 } })

const { id: LINK, link: LINKED, published: PAIR } = JSON.parse(readFileSync(new URL('fixtures/costing-link/pair.json', import.meta.url), 'utf8')) as { id: string; link: CostingLink; published: PublishedLink }
/** The file has each feed as its texts, so that it can be read. */
const zipped = (feed: unknown) => { const data = zipSync(Object.fromEntries(Object.entries(feed as Record<string, string>).map(([name, text]) => [name, strToU8(text)]))); return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer }
const withoutBlocks = (feed: unknown): Record<string, string> => {
  const { 'trips.txt': trips, ...rest } = feed as Record<string, string>
  const rows = trips!.trim().split('\n').map((row) => row.split(','))
  const at = rows[0]!.indexOf('block_id')
  return { ...rest, 'trips.txt': rows.map((row) => row.toSpliced(at, 1).join(',')).join('\n') }
}
const published = (): PublishedLink => structuredClone({ ...PAIR, existing: { ...PAIR.existing!, feed: zipped(PAIR.existing!.feed) }, proposed: { ...PAIR.proposed!, feed: zipped(PAIR.proposed!.feed) } })
const database = openDatabase('link', ['links', 'published', 'changes'])
const put = (id: string, link: CostingLink, what: PublishedLink) => database.write([{ store: 'links', key: id, value: link }, { store: 'published', key: id, value: what }])
const linkAt = (id: string) => database.get<CostingLink>('links', id)
/** Everything that follows a change has run. */
const settled = () => new Promise((resolve) => { setTimeout(resolve, 30) })
const made = async (id = LINK): Promise<Project> => { const found = await projectOf(id); assert.ok(found && 'made' in found); return found.made }
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= Math.abs(b) * 1e-4 + 1e-6, `${what}: ${a} is not ${b}`)

test('the record that the costing tool writes can be read, and no other', () => {
  assert.ok(costingLinkOf(LINKED) && publishedLinkOf(PAIR))
  assert.deepEqual([costingLinkOf({ ...LINKED, version: 2 }), publishedLinkOf({ ...PAIR, version: 2 }), costingLinkOf(undefined), costingLinkOf({ ...LINKED, existing: { scenario: 'a' } })], [null, null, null, null])
})

test('a new project has both sides as networks, their costs and the settings of the costing tool', async () => {
  await put(LINK, LINKED, published())
  const project = await made()
  assert.deepEqual([project.name, brokenLinks(project), project.order.map((id) => project.layers[id]!.name)], ['Test Transit · Frequent', [], ['Frequent', 'Today']])
  const [proposed, existing] = project.order.map((id) => project.layers[id]!)
  assert.ok(isFeed(proposed) && isFeed(existing))
  assert.deepEqual([proposed.source.network, existing.source.network, project.costing!.proposed!.layerId, project.costing!.existing!.layerId], ['proposed', 'existing', proposed.id, existing.id])
  const { perHour, layover, deadheadPercent, sparePercent, days } = project.study.cost
  assert.deepEqual([Number(perHour.toFixed(3)), layover.percent, deadheadPercent, sparePercent, days], [127.308, 18, 5, 15, PAIR.cost!.days])
  assert.deepEqual([basisIn(project.costing!), hasBlocks(project.costing!)], ['estimate', false])
  assert.deepEqual(readProject(structuredClone(project)), project)
})

test('its own estimate from the feed is the same as the one of the costing tool', async () => {
  // With blocks, layover would come from those.
  await put('trips', LINKED, { ...published(), existing: { ...PAIR.existing!, feed: zipped(withoutBlocks(PAIR.existing!.feed)) }, proposed: { ...PAIR.proposed!, feed: zipped(withoutBlocks(PAIR.proposed!.feed)) } })
  const project = structuredClone(await made('trips'))
  delete project.costing
  for (const name of ['existing', 'proposed'] as const) {
    const cost = await analyze(project, 'cost', { routes: 'all', network: name === 'existing' ? name : undefined })
    for (const { id, gaps, figures } of PAIR[name]!.routes) {
      if (gaps.length) continue
      const [key, own] = Object.entries(cost.routes).find(([one]) => one.endsWith(`/${id}`))!
      const there = figures.estimate!
      assert.equal(own.year.trips, there.year.trips, key)
      near(own.year.hours, there.year.hours, 'hours')
      near(own.year.cost, there.year.cost, 'cost')
      for (const day of ['weekday', 'saturday'] as const) near(own.days[day]?.hours ?? 0, there.days[day]?.hours ?? 0, day)
    }
  }
})

test('costs are those of the costing tool, with what cannot be drawn, and vehicles counted here', async () => {
  const project = await made()
  const [now, both] = [await analyze(project, 'cost', { routes: 'all', network: 'existing' }), await analyze(project, 'cost', { routes: 'all', network: 'compare' })]
  const { existing, proposed } = PAIR
  near(now.year.cost, existing!.figures.estimate!.year.cost, 'existing')
  near(both.year.cost, proposed!.figures.estimate!.year.cost, 'proposed')
  near(both.before!.year.hours, existing!.figures.estimate!.year.hours, 'before')
  assert.ok(now.vehicles > 0)
  // One alone, which the total is then about.
  const [key] = Object.keys(both.routes)
  const one = await analyze(project, 'cost', { routes: [key!], network: undefined })
  near(one.year.cost, proposed!.routes.find(({ id }) => key!.endsWith(id))!.figures.estimate!.year.cost, 'one')
  const result = { kind: 'cost', id: 'c', name: '', inputsHash: '', output: both, inputs: { routes: 'all', network: 'proposed' } } as never
  assert.deepEqual(resultProblems(project, result, null).map(({ text }) => text), ['Only in the total: 20'])
  assert.deepEqual(resultProblems(project, { kind: 'coverage', output: null, inputs: { routes: 'all', network: 'existing' } } as never, null), [])
  assert.deepEqual(resultProblems(project, { kind: 'coverage', output: null, inputs: { routes: 'all', network: 'proposed' } } as never, null).map(({ text }) => text), ['No stop locations: 20'])
})

test('cost comes from blocks once both sides have them, unless the estimate is chosen', async () => {
  const blocked = published()
  blocked.proposed!.figures.blocks = { ...structuredClone(blocked.proposed!.figures.estimate!), year: { trips: 20146, hours: 9000, miles: 1, cost: 1_145_772 } }
  for (const { figures } of blocked.proposed!.routes) figures.blocks = structuredClone(figures.estimate)
  await put('blocked', LINKED, blocked)
  const project = structuredClone(await made('blocked'))
  assert.deepEqual([basisIn(project.costing!), takenOf(project.costing!).chosen], ['blocks', false])
  const { year } = await analyze(project, 'cost', { routes: 'all', network: undefined })
  assert.deepEqual([year.trips, year.hours, year.cost], [20146, 9000, 1_145_772])
  project.costing!.costFrom = 'estimate'
  assert.deepEqual([basisIn(project.costing!), takenOf(project.costing!).chosen], ['estimate', true])
  near((await analyze(project, 'cost', { routes: 'all', network: undefined })).year.cost, PAIR.proposed!.figures.estimate!.year.cost, 'estimate')
})

test('what is linked in Settings stays when the rest is reset', async () => {
  const project = structuredClone(await made())
  assert.equal(isAdjusted(project, 'cost'), false)
  project.study.cost.sparePercent = 25
  assert.equal(isAdjusted(project, 'cost'), true)
  resetSettings(project, 'cost')
  assert.deepEqual([project.study.cost.sparePercent, project.study.cost.layover.percent], [15, 18])
})

after(followCosting())
test('the costing tool is told what is here, and an update brings what has changed since', async () => {
  await put(LINK, LINKED, published())
  await openNew(await made())
  await settled()
  const { id, name } = store.get()
  const told = (await linkAt(LINK))!
  assert.deepEqual([told.analysis, told.costing, told.taken!.basis, Object.keys(told.taken!.existing!)], [{ id, name }, LINKED.costing, 'estimate', ['existing-10', 'existing-5']])
  assert.deepEqual(told.taken, takenOf(store.get().costing!))
  const rows = () => rowsFor(store.get().costing!, costingLink.get())
  assert.equal(somethingWaits(rows()), false)

  // One comes more often there, one is new, one is gone, and the first keeps its line.
  const next = published()
  const [first, second] = next.proposed!.routes
  Object.assign(first!, { every: 15, marks: { ...first!.marks, trips: 'more' } })
  next.proposed!.routes = [first!, { ...second!, id: 'proposed-30', number: '30' }]
  await put(LINK, { ...told, proposed: { ...told.proposed!, scenario: { id: 'proposed', name: 'More often' } } }, next)
  const before = store.get()
  const layerId = before.costing!.proposed!.layerId!
  store.edit('Set route color', (draft) => { (draft.layers[layerId]!.source as { hiddenRouteIds?: string[] }).hiddenRouteIds = ['proposed-10'] })
  const { look } = await import('../src/costingLink.ts')
  await look()
  const [, proposed] = rows()!
  assert.deepEqual(proposed!.rows.map(({ routeId, line, trips }) => [routeId, line, trips]), [['proposed-10', 'same', { from: 30, to: 15 }], ['proposed-30', 'locations', 'new'], ['proposed-20', 'removed', 'none']])
  assert.equal(somethingWaits(rows()), true)

  const { files, layers } = store.get()
  await updateFromCosting()
  await settled()
  const after = store.get()
  assert.deepEqual([somethingWaits(rows()), store.undoLabel(), after.costing!.proposed!.layerId, after.layers[layerId]!.name], [false, 'Update from costing tool', layerId, 'More often'])
  assert.deepEqual((after.layers[layerId]!.source as { hiddenRouteIds?: string[] }).hiddenRouteIds, ['proposed-10'])
  // Only the side that changed has another file.
  const fileOf = (all: Project['layers'], one: string) => (all[one]!.source as { fileId: string }).fileId
  assert.notEqual(fileOf(after.layers, layerId), fileOf(layers, layerId))
  assert.equal(fileOf(after.layers, after.costing!.existing!.layerId!), fileOf(layers, after.costing!.existing!.layerId!))
  assert.equal(Object.keys(after.files).length, Object.keys(files).length)
  assert.deepEqual(Object.keys((await linkAt(LINK))!.taken!.proposed!), ['proposed-10', 'proposed-30'])
  // Undo takes it back, and then it waits again.
  store.undo()
  await settled()
  assert.equal(somethingWaits(rows()), true)
  assert.deepEqual(Object.keys((await linkAt(LINK))!.taken!.proposed!), ['proposed-10', 'proposed-20'])
  assert.deepEqual(chosenRoutes(store.get(), 'all', 'proposed').feeds.map((feed) => feed.layerId), [layerId])
})

test('deleting a layer unlinks its side, the last one unlinks the project, and undo brings both back', async () => {
  const { costing } = store.get()
  const [existing, proposed] = [costing!.existing!.layerId!, costing!.proposed!.layerId!]
  store.edit('Delete', (draft) => removeItems(draft, [existing]))
  await settled()
  assert.deepEqual([store.get().costing!.existing, (await linkAt(LINK))!.existing, (await linkAt(LINK))!.taken!.existing], [null, null, null])
  await updateFromCosting()
  assert.deepEqual([store.get().costing!.existing, brokenLinks(store.get())], [null, []])
  store.edit('Delete', (draft) => removeItems(draft, [proposed]))
  await settled()
  assert.deepEqual([store.get().costing, await linkAt(LINK)], [undefined, undefined])
  while (store.undoLabel()) store.undo()
  await settled()
  assert.deepEqual([store.get().costing!.existing!.layerId, (await linkAt(LINK))!.existing!.scenario.name], [existing, 'Today'])
})

test('a side without anything to draw any more keeps its timetable, and is not said to have the new one', async () => {
  const [before, told] = [store.get(), (await linkAt(LINK))!]
  const next = published()
  next.proposed!.feed = null
  for (const [i, route] of next.proposed!.routes.entries()) Object.assign(route, { gaps: ['locations'], every: 15, marks: { line: `gone ${i}`, trips: `more ${i}`, cost: { blocks: null, estimate: `dear ${i}` } } })
  await put(LINK, told, next)
  await updateFromCosting()
  await settled()
  const { costing, layers } = store.get()
  const side = costing!.proposed!
  assert.deepEqual([side.layerId, layers[side.layerId!]!.source, brokenLinks(store.get())], [before.costing!.proposed!.layerId, before.layers[side.layerId!]!.source, []])
  const was = before.costing!.proposed!.routes[0]!
  assert.deepEqual([side.routes[0]!.gaps, side.routes[0]!.marks], [[], { ...was.marks, cost: { blocks: null, estimate: 'dear 0' } }])
  const [, proposed] = rowsFor(costing!, costingLink.get())!
  assert.deepEqual([proposed!.rows[0]!.trips, proposed!.rows[0]!.cost, somethingWaits([proposed!])], [{ from: 30, to: 15 }, 'same', false])
  while (store.undoLabel()) store.undo()
  await put(LINK, told, published())
  await settled()
})

test('with one side deleted here, the other alone says where cost comes from', async () => {
  const [pair, half] = [store.get().costing!, published()]
  half.proposed!.figures.blocks = structuredClone(half.proposed!.figures.estimate!)
  for (const route of half.proposed!.routes) Object.assign(route, { figures: { ...route.figures, blocks: route.figures.estimate }, marks: { ...route.marks, cost: { ...route.marks.cost, blocks: 'b' } } })
  const alone = { ...pair, existing: null, proposed: { ...pair.proposed!, figures: half.proposed!.figures, routes: half.proposed!.routes } }
  half.existing!.figures.blocks = null
  assert.equal(basisIn(alone), 'blocks')
  assert.equal(somethingWaits(rowsFor(alone, { linkId: alone.linkId, link: LINKED, published: half })), false)
})

test('costs that no layer stands for are not said to be in the total', async () => {
  const project = structuredClone(await made('trips'))
  project.costing!.proposed!.layerId = null
  const result = { kind: 'cost', output: null, inputs: { routes: 'all', network: 'proposed' } } as never
  assert.deepEqual(resultProblems(project, result, null).map(({ text }) => text), ['No stop locations: 20'])
})

test('a copy of a linked project gets a link of its own, and each goes with its project', async () => {
  const original = store.get()
  await library.save({ ...original, id: 'saved' }, 0)
  await database.write([{ store: 'links', key: LINK, value: { ...(await linkAt(LINK))!, analysis: { id: 'saved', name: 'Original' } } }])
  await openNew({ ...original, id: 'copy' })
  await settled()
  const own = store.get().costing!.linkId
  assert.notEqual(own, LINK)
  assert.deepEqual([(await linkAt(LINK))!.analysis!.id, (await linkAt(own))!.analysis!.id, !!publishedLinkOf(await database.get('published', own))], ['saved', 'copy', true])
  await deleteSaved('saved')
  assert.deepEqual([await linkAt(LINK), await database.get('published', LINK), !!(await linkAt(own))], [undefined, undefined, true])
})

test('the next project of the same costing project starts from the last one', async () => {
  const last = structuredClone(store.get())
  last.study.near.bus = { along: 'streets', minutes: 7 }
  last.features.place = { type: 'point', id: 'place', name: 'Union Station', at: [-105, 39.75], role: null }
  last.order.push('place')
  await openNew({ ...last, id: 'last' })
  const other: CostingLink = { ...LINKED, proposed: { scenario: { id: 'late', name: 'Late' }, tripProfile: { id: 'late-profile', name: 'Weeknights' }, blockingScenario: null } }
  await put('other', other, published())
  const next = await made('other')
  assert.deepEqual([next.name, next.study.near.bus, next.features.place!.name, next.order.length, next.costing!.linkId, brokenLinks(next)], ['Test Transit · Late · Weeknights', { along: 'streets', minutes: 7 }, 'Union Station', 3, 'other', []])
  assert.equal(await projectOf('nothing'), null)
  // The last one is of no use when it cannot be read.
  await library.save({ ...last, id: 'unread', version: 99 as never }, 0)
  await openNew()
  assert.equal((await made('other')).name, 'Test Transit · Late · Weeknights')
})

test('the first side without blocks is named, and what no transit route has is said once', () => {
  const blind = structuredClone(PAIR)
  for (const route of blind.existing!.routes) route.gaps = ['locations']
  const [existing] = linkRows({ ...LINKED, version: LINK_VERSION } as CostingLink, blind)
  assert.deepEqual([existing!.problems, existing!.rows.map(({ line }) => line)], [['locations'], ['none', 'none']])
  assert.equal(routeKey('a', 'b'), 'a/b')
})
