// A feed in the app: its tables, copies, counts of riders, and what is saved.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { timetable, zipped } from './fixtures/timetable.ts'
import { openFiles } from '../src/data/openFile.ts'
import { feeds, askFigures, keysChosen, leftOut, openedFeed, readFeed, routesAtStop, routesMeant, routeShown, stopShown } from '../src/feeds.ts'
import { addFeed } from '../src/project/addShapes.ts'
import { newProject } from '../src/project/create.ts'
import { readProject } from '../src/project/open.ts'
import { isFeed, routeKey, stopKey, type FeedLayer } from '../src/project/routes.ts'
import { feedShapesOut, hasShapes } from '../src/project/shapesOut.ts'
import type { Result } from '../src/project/types.ts'
import { addResult, followResults } from '../src/results.ts'
import { hasUsualName, newName } from '../src/resultNames.ts'
import { store } from '../src/session.ts'
import { openDatabase } from '../src/storage.ts'
import { addCounts } from '../src/ui/add/counts.ts'
import { copyFeedRoute, toggleFeedRoutes } from '../src/ui/feedActions.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { feedRoutesTable, feedStopsTable } from '../src/ui/table/feedTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { select, view } from '../src/view.ts'

followResults()
const zip = zipped(timetable())
await openDatabase('files', ['files']).write([{ store: 'files', key: 'city', value: zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) }])
const feed = (await readFeed('city'))!

let id = ''
const layer = () => { const found = store.get().layers[id]; assert.ok(isFeed(found)); return found as FeedLayer }
beforeEach(() => {
  const project = newProject()
  id = addFeed(project, { id: 'city', name: 'city.zip', kind: 'gtfs', bytes: zip.length }, 'City Transit', feed.busiest)
  store.open(project)
  select([])
})
const route = (name: string) => routeKey(id, name)
const stop = (name: string) => stopKey(id, name)
const lines = (csv: string) => csv.trim().split(/\r?\n/)
const riders = async (csv: string) => {
  const { sets } = await openFiles({ files: [{ name: 'riders.csv', data: new Blob([csv]) }] })
  assert.ok(sets[0]!.counts, 'has counts')
  return addCounts(sets[0]!.counts)
}

const answered = async (result: string) => {
  for (let i = 0; i < 400 && !store.get().results[result]?.output; i++) await new Promise((resolve) => setTimeout(resolve, 10))
  return store.get().results[result]!
}

test('the tables of a feed have what runs, and riders next to the names once there are any', async () => {
  await askFigures(store.get(), layer())
  const { found } = feeds.get().figures[id]!
  const [routes, stops] = [feedRoutesTable, feedStopsTable].map((tableOf) => () => { const { columns, rows } = tableOf(store.get(), layer(), feed, found); return lines(toCSV(columns, rows)) }) as [() => string[], () => string[]]
  assert.deepEqual(routes().slice(0, 2), ['Number,Name,Mode,Network,ADA paratransit,Weekday trips,Saturday trips,Sunday trips,Weekday every (min),Run time (min),Length (mi),Weekday boardings/day,Saturday boardings/day,Sunday boardings/day', '1,Broadway,Bus,Existing and proposed,Required,68,24,0,15,20,3.38,,,'])
  assert.deepEqual(await riders('Route,Weekday,Saturday\n1,"9,000",4000\nR,12000,\n'), [])
  assert.deepEqual(routes().map((line) => line.split(',').slice(0, 8).join()), ['Number,Name,Mode,Network,ADA paratransit,Weekday boardings/day,Saturday boardings/day,Sunday boardings/day', '1,Broadway,Bus,Existing and proposed,Required,9000,4000,', '2,Colfax,Bus,Existing and proposed,Required,,,', 'R,Rail,Light rail,Existing and proposed,Required,12000,,'])
  assert.equal(stops().find((line) => line.startsWith('Broadway & Colfax')), 'Broadway & Colfax,103,1,68,24,0,,,')
})

test('riders in a file go to what has the name, one step to undo, and the table shows them', async () => {
  assert.deepEqual(await riders('Stop ID,Stop Name,Day Type,Boardings,Alightings\nb3,Broadway & Colfax,Weekday,700,650\nc4,Colfax & York,Saturday,80,75\nzz,Total,Weekday,780,725\n'), ['zz'])
  assert.deepEqual(layer().source.riders, { routes: {}, stops: { b3: { weekday: 700 }, c4: { saturday: 80 } } })
  assert.deepEqual([view.get().selected, view.get().tableOpen, view.get().feedPart, store.undoLabel()], [[id], true, 'stops', 'Add riders'])
  store.undo()
  assert.equal(layer().source.riders, undefined)
  assert.equal(await riders('Route,Riders\n99,5\n'), null)
})

test('a file with route and stop totals applies once and undoes as one edit', async () => {
  await riders('Route,Weekday\n1,70\n')
  const before = layer().source.riders
  const csv = 'Route,Stop,Direction,Weekday,Saturday\n1,,Both,9000,\n1,,N,5000,\n1,,S,4000,\n1,b1,N,5000,100\n1,b2,S,4000,200\n2,,Total,400,\n2,,North,220,\n2,,South,180,\n'
  assert.deepEqual(await riders(csv), [])
  assert.deepEqual(layer().source.riders, {
    routes: { BR: { weekday: 9000, saturday: 300 }, CX: { weekday: 400 } },
    stops: { b1: { weekday: 5000, saturday: 100 }, b2: { weekday: 4000, saturday: 200 } },
  })
  store.undo()
  assert.deepEqual(layer().source.riders, before)
})

test('crossed subtotals cannot replace even the unambiguous routes of the same file', async () => {
  await riders('Route,Weekday\n1,70\n2,60\n')
  const before = layer().source.riders
  const csv = 'Route,Direction,Time of Day,Weekday\n1,N,All,50\n1,Both,AM,40\n2,N,AM,30\n'
  assert.deepEqual(await riders(csv), { problem: 'overlappingCounts', rows: ['Route 1'] })
  assert.deepEqual(layer().source.riders, before)
  assert.deepEqual(await riders(csv + '1,Both,All,75\n'), [])
  assert.equal(layer().source.riders?.routes.BR?.weekday, 75)
})

test('a result is named for what it is about, and follows it until it has a name of its own', () => {
  const nameOf = (kind: Parameters<typeof addResult>[0], shapes: number[]) => { select([id], shapes); const made = addResult(kind)!; return store.get().results[made]!.name }
  assert.equal(nameOf('coverage', [0]), 'Route 1 Service Levels')
  assert.equal(nameOf('coverage', [0]), 'Route 1 Service Levels 2')
  assert.equal(nameOf('areaProfile', [0, 1]), 'Routes 1, 2 Area Profile')
  assert.equal(nameOf('cost', []), 'City Transit Operating Cost')
  assert.equal(nameOf('frequency', [0]), 'Route 1 Street Service Levels')
  assert.equal(nameOf('routeReach', [0]), 'Route 1 Market Analysis')
  assert.equal(nameOf('stops', [feed.stopAt.get('b3')!]), 'Broadway & Colfax Stop Analysis')
  assert.equal(nameOf('reach', [feed.stopAt.get('b3')!, feed.stopAt.get('c2')!]), 'Travel Times From 2 Stops')
  assert.equal(newName(store.get(), { kind: 'coverage', inputs: { routes: 'all', time: 'Midday' } }, ''), 'Service Levels')
  assert.equal(newName(store.get(), { kind: 'routeReach', inputs: { routes: 'all', minutes: 45 } }, ''), 'Route Market Analysis')
  assert.equal(newName(store.get(), { kind: 'frequency', inputs: { routes: 'all', lines: [] } }, ''), 'Corridor Service Levels')
  // Names from before still follow what the result is about.
  const own = (kind: 'coverage' | 'frequency' | 'routeReach', name: string) => { const made = addResult(kind)!; return { ...store.get().results[made]!, name } as Result }
  for (const [kind, name] of [['coverage', 'Route 1 Transit Coverage'], ['frequency', 'Route 1 Service Levels'], ['routeReach', 'Route 1 Route Access'], ['frequency', 'Route 1 Street Service Levels 2']] as const) {
    select([id], [0])
    assert.ok(hasUsualName(store.get(), own(kind, name)), name)
  }
  select([id], [0])
  assert.ok(!hasUsualName(store.get(), own('coverage', 'Midday, for the board')))
})

test('another of the same analysis starts with the distances of the last', () => {
  select([id], [0])
  const first = addResult('areaProfile')!
  store.edit('Set distance', ({ results }) => { const one = results[first]!; if (one.kind === 'areaProfile') one.inputs = { ...one.inputs, near: { along: 'straight', miles: 1 }, whole: true } })
  select([id], [1])
  const second = addResult('areaProfile')!
  assert.deepEqual(store.get().results[second]!.inputs, { ids: [route('CX')], near: { along: 'straight', miles: 1 }, whole: true })
})

test('a table that is no count of riders is not taken for one', async () => {
  for (const csv of ['Name,Lat,Lng\nA,39.7,-105\n', 'Route,Trips\n15,200\n', 'Route,Month,Riders\n15,2026-01,900\n15,2026-02,950\n', 'Route,Weekday\n15,\n']) {
    const { sets } = await openFiles({ files: [{ name: 'a.csv', data: new Blob([csv]) }] })
    assert.equal(sets[0]?.counts, undefined, csv)
  }
})

test('a feed among files is known by its timetable', async () => {
  const { feeds: found, sets, unread } = await openFiles({ files: [{ name: 'city.zip', data: new Blob([zip]) }, { name: 'a.csv', data: new Blob(['name,lat,lng\nA,39.7,-105']) }] })
  assert.deepEqual([found.map(({ name }) => name), sets.length, unread], [['city'], 1, []])
})

test('dates that change back while others are worked out keep their own figures', async () => {
  const other = (weekday: string): FeedLayer => ({ ...layer(), source: { ...layer().source, dates: { ...feed.busiest, weekday } } })
  await askFigures(store.get(), layer())
  const before = feeds.get().figures[id]
  // A Sunday, when little runs.
  const pending = askFigures(store.get(), other('20260104'))
  await askFigures(store.get(), layer())
  await pending
  assert.equal(feeds.get().figures[id], before)
  await askFigures(store.get(), other('20260104'))
  assert.equal(feeds.get().figures[id]!.found!.routes.CX!.trips.weekday, 96)
  assert.equal(feeds.get().figures[id]!.found!.routes.BR!.trips.weekday, 0)
})

test('a project with results about a stop and a transit route of a feed opens again', () => {
  for (const [shape, kinds] of [[feed.routes.length, ['areaProfile', 'reach']], [0, ['areaProfile', 'coverage', 'cost']]] as const) {
    select([id], [shape])
    for (const kind of kinds) assert.ok(addResult(kind), kind)
  }
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(store.get()))), store.get())
})

test('a feed goes out as its transit routes and stops, or the chosen ones', () => {
  store.edit('Set riders', (draft) => { (draft.layers[id] as FeedLayer).source.riders = { routes: { BR: { weekday: 900 } }, stops: {} } })
  const all = feedShapesOut(layer(), feed, [])
  assert.equal(all.length, feed.routes.reduce((sum, { paths }) => sum + paths.length, 0) + feed.stops.length)
  const [line, point] = feedShapesOut(layer(), feed, [0, feed.stopAt.get('b3')!])
  assert.deepEqual([line!.geometry.type, line!.name, line!.fields.number, line!.fields.mode, line!.fields.riders], ['line', 'Broadway', '1', 'Bus', 900])
  assert.deepEqual([point!.geometry.type, point!.name, point!.fields], ['point', 'Broadway & Colfax', { type: 'Stop', stop_code: '103', routes: '1' }])
  select([id], [0])
  const cost = addResult('cost')!
  assert.deepEqual([hasShapes(store.get(), [cost]), hasShapes(store.get(), [cost, id])], [false, true])
})

test('what is chosen in a feed goes by its key', () => {
  const project = store.get()
  const [first, last] = [0, feed.routes.length + feed.stops.findIndex((one) => one.id === 'b3')]
  assert.deepEqual(keysChosen(project, [id], [first, last]), [route('BR'), stop('b3')])
  assert.deepEqual(keysChosen(project, [id], []), ['BR', 'CX', 'RL'].map(route))
  assert.deepEqual([routeShown(project, route('CX'))!.name, stopShown(project, stop('b3'))!.code, routeShown(project, route('gone'))], ['Colfax', '103', null])
  assert.deepEqual(routesAtStop(layer(), openedFeed(layer())!, feed.stops.find((one) => one.id === 'c3')!), [route('CX')])
  // Shape 0 of any layer that is not a feed is just that layer.
  assert.deepEqual(keysChosen(project, ['drawn'], []), ['drawn'])
})

test('a copy is one step to undo and takes the place of the original, on the map and in answers', async () => {
  await copyFeedRoute(id, 'BR')
  const [copy] = Object.values(store.get().transitRoutes)
  assert.deepEqual([view.get().selected, store.undoLabel(), copy!.replaces], [[copy!.id], 'Copy transit route', [route('BR')]])
  assert.deepEqual(routesMeant(store.get(), { routes: 'all' }).map(({ key }) => key), [copy!.id, route('CX'), route('RL')])
  assert.deepEqual(leftOut(store.get(), layer()), { routes: ['BR'], stops: ['b1', 'b2', 'b3', 'b4', 'b5'] })
  store.undo()
  assert.deepEqual(leftOut(store.get(), layer()), { routes: [], stops: [] })
  toggleFeedRoutes(id, ['CX'], true)
  assert.deepEqual([leftOut(store.get(), layer()).routes, routesMeant(store.get(), { routes: 'all' }).length], [['CX'], 3])
  toggleFeedRoutes(id, ['CX'], false)
  assert.equal(layer().source.hiddenRouteIds, undefined)
})

test('service and cost has a row for each transit route, with riders per hour once they are counted', async () => {
  await riders('Route,Weekday\n1,9000\n')
  const result = await answered(addResult('cost')!)
  const [table] = resultTables(store.get(), result)
  const [head, ...rows] = lines(toCSV([...table!.columns, ...table!.more], table!.rows, table!.total)).map((line) => line.split(','))
  assert.deepEqual(head!.slice(0, 6), ['Number', 'Name', 'Cost per year ($)', 'Revenue hours per year', 'Trips per year', 'Vehicles'])
  assert.deepEqual(rows.map(([number]) => number), ['1', '2', 'R', 'All'])
  const at = (label: string) => head!.indexOf(label)
  assert.deepEqual([rows[0]![at('Riders per trip')], rows[1]![at('Riders per trip')], rows[3]![at('Riders per trip')]], [String(Math.round((9000 / 68) * 10) / 10), '', String(Math.round((9000 / 68) * 10) / 10)])
  assert.equal(rows[0]![at('Vehicles counted by')], 'Vehicles out at once')
})

test('stops and the transfers among them have a table each', async () => {
  select([id], [feed.routes.length + feed.stops.findIndex((one) => one.id === 'b3'), feed.routes.length + feed.stops.findIndex((one) => one.id === 'c2')])
  const made = addResult('stops')!
  const [stops, transfers] = resultTables(store.get(), await answered(made))
  assert.deepEqual([stops!.label, stops!.rows.length, transfers!.label, transfers!.rows.length], ['Stops', 2, 'Transfers', 8])
  assert.ok(lines(toCSV(transfers!.columns, transfers!.rows)).some((line) => line.startsWith('"1 Broadway, Southbound","2 Colfax, Eastbound",')))
})

test('two layers of one file have the figures of their own dates', async () => {
  const copy: FeedLayer = { ...layer(), id: 'copy', source: { ...layer().source, dates: { ...feed.busiest, weekday: '20260104' } } }
  await Promise.all([askFigures(store.get(), layer()), askFigures(store.get(), copy)])
  assert.deepEqual([id, 'copy'].map((one) => feeds.get().figures[one]!.found!.routes.BR!.trips.weekday > 0), [true, false])
})
