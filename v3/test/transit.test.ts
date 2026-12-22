import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distFt, lengthMi, type LngLat } from '../src/engines/paths.ts'
import { addFeature } from '../src/project/add.ts'
import { removeItems } from '../src/project/arrange.ts'
import { brokenLinks } from '../src/project/check.ts'
import { createProjectStore } from '../src/project/store.ts'
import * as transit from '../src/project/transit.ts'
import type { Id, Project, RouteFeature } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

/** Makes a change to the sample project, and checks that nothing in it is left dangling. */
function after(change: (draft: Project) => void, start = sampleProject()): Project {
  const store = createProjectStore(start)
  store.edit('Change', change)
  assert.deepEqual(brokenLinks(store.get()), [])
  return store.get()
}
const names = (project: Project, id: Id) => project.transitRoutes[id]!.directions.map((direction) => transit.directionName(project, direction))
const near = (actual: number, expected: number, within = 1e-6) => assert.ok(Math.abs(actual - expected) < within, `expected ${expected}, got ${actual}`)

test('a drawing becomes a transit route that runs both ways', () => {
  let id: Id | null = null
  const project = after((draft) => {
    draft.features.trail!.name = '12L Cherry Creek'
    id = transit.makeTransitRoute(draft, 'trail')
  })
  const route = project.transitRoutes[id!]!
  assert.deepEqual([route.number, route.name, route.color, route.groupId, route.look], ['12L', 'Cherry Creek', '#2f855a', 'ideas', { dash: 'dashed' }])
  assert.deepEqual(names(project, id!), ['Eastbound', 'Westbound'])
  assert.equal(project.features.trail!.look, undefined)
  assert.equal(project.order.indexOf(id!), project.order.indexOf('trail') - 1)
  // And back again.
  const back = after((draft) => { transit.unmakeTransitRoute(draft, id!) }, project)
  assert.deepEqual([back.features.trail!.name, back.features.trail!.look, back.features.trail!.groupId], ['12L Cherry Creek', { dash: 'dashed', color: '#2f855a' }, 'ideas'])
  assert.deepEqual(back.order, sampleProject().order)
})
test('a closed drawing becomes a loop, and a loop can run both ways', () => {
  let id = ''
  const project = after((draft) => {
    const loop = addFeature(draft, { type: 'line', path: [[-105, 39.7], [-104.98, 39.7], [-104.98, 39.72], [-105, 39.72], [-105, 39.7]] })
    id = transit.makeTransitRoute(draft, loop)!
  })
  assert.deepEqual(names(project, id), ['Counterclockwise'])
  assert.equal(transit.isLoop(project, project.transitRoutes[id]!), true)
  assert.deepEqual(names(after((draft) => transit.setBothWays(draft, id, true), project), id), ['Counterclockwise', 'Clockwise'])
})
test('new transit routes take colors that are not used yet', () => {
  const project = after((draft) => {
    for (const path of [[[-105, 39.7], [-105, 39.8]], [[-105.1, 39.7], [-105.1, 39.8]]] as LngLat[][]) transit.makeTransitRoute(draft, addFeature(draft, { type: 'line', path }))
  })
  const colors = Object.values(project.transitRoutes).map(({ color }) => color)
  assert.equal(new Set(colors).size, 4)
})
test('a stop on the path of a new transit route is on it', () => {
  let id = ''
  const project = after((draft) => { id = transit.makeTransitRoute(draft, addFeature(draft, { type: 'line', path: [[-104.9598, 39.70], [-104.9598, 39.76]] }))! })
  assert.deepEqual(transit.patternsOf(project.transitRoutes[id]!).map(({ stopIds }) => stopIds), [['s-york'], ['s-york']])
})

test('stops come in the order of travel, each way', () => {
  const project = sampleProject()
  const [out, back] = transit.patternsOf(project.transitRoutes.r15!)
  assert.deepEqual(transit.stopsOf(project, out!), ['s-federal', 's-broadway', 's-york'])
  assert.deepEqual(transit.stopsOf(project, back!), ['s-york', 's-broadway', 's-federal'])
})
test('a short turn runs between two stops, both ways, and follows the path when it changes', () => {
  const project = after((draft) => {
    const pattern = transit.addPattern(draft, 'r15')
    transit.setRange(draft, 'r15', { direction: null, pattern }, 'from', 's-broadway')
    transit.setRange(draft, 'r15', { direction: null, pattern }, 'to', 's-york')
  })
  const [full, short, fullBack, shortBack] = transit.patternsOf(project.transitRoutes.r15!)
  assert.deepEqual(transit.stopsOf(project, short!), ['s-broadway', 's-york'])
  assert.deepEqual(transit.stopsOf(project, shortBack!), ['s-york', 's-broadway'])
  const length = distFt([-104.9875, 39.7402], [-104.9598, 39.7402]) / 5280
  near(lengthMi(transit.tripPath(project, short!)), length, 1e-3)
  near(lengthMi(transit.tripPath(project, shortBack!)), length, 1e-3)
  assert.equal(transit.stopsOf(project, full!).length, transit.stopsOf(project, fullBack!).length)
  // Deleting the stop it starts from gives it the whole way again.
  const without = after((draft) => removeItems(draft, ['s-broadway']), project)
  assert.deepEqual(transit.stopsOf(without, transit.patternsOf(without.transitRoutes.r15!)[1]!), ['s-federal', 's-york'])
  const removed = after((draft) => transit.removePattern(draft, 'r15', 1), project)
  assert.deepEqual(removed.transitRoutes, sampleProject().transitRoutes)
})
test('the way back can have its own path, and share one again', () => {
  const project = after((draft) => transit.setOwnReturn(draft, 'r15', true))
  const [out, back] = transit.patternsOf(project.transitRoutes.r15!)
  assert.notEqual(out!.path.featureId, back!.path.featureId)
  assert.equal(transit.hasOwnReturn(project.transitRoutes.r15!), true)
  const drawing = project.features[back!.path.featureId] as RouteFeature
  assert.deepEqual([drawing.type, drawing.path[0], drawing.waypoints], ['route', [-104.9403, 39.7402], [0, 16]])
  assert.deepEqual(names(project, 'r15'), ['Eastbound', 'Westbound'])
  const shared = after((draft) => transit.setOwnReturn(draft, 'r15', false), project)
  assert.equal(transit.hasOwnReturn(shared.transitRoutes.r15!), false)
  assert.equal(Object.keys(shared.features).length, Object.keys(sampleProject().features).length)
})
test('a drawing that leads back is the way back; one that goes elsewhere is a pattern', () => {
  const back = after((draft) => transit.addPath(draft, addFeature(draft, { type: 'line', path: [[-104.9403, 39.7415], [-105.0251, 39.7415]] }), 'r15'))
  assert.equal(transit.hasOwnReturn(back.transitRoutes.r15!), true)
  assert.deepEqual(names(back, 'r15'), ['Eastbound', 'Westbound'])
  const branch = after((draft) => transit.addPath(draft, addFeature(draft, { type: 'line', path: [[-105.0251, 39.7402], [-104.96, 39.7402], [-104.96, 39.70]] }), 'r15'))
  assert.deepEqual(branch.transitRoutes.r15!.directions.map(({ patterns }) => patterns.map(({ path }) => path.reversed)), [[false, false], [true, true]])
})
test('one way drops the way back and what only it used', () => {
  const own = after((draft) => transit.setOwnReturn(draft, 'r15', true))
  const oneWay = after((draft) => transit.setBothWays(draft, 'r15', false), own)
  assert.equal(oneWay.transitRoutes.r15!.directions.length, 1)
  assert.equal(Object.keys(oneWay.features).length, Object.keys(sampleProject().features).length)
  assert.deepEqual(names(after((draft) => transit.setBothWays(draft, 'r15', true), oneWay), 'r15'), ['Eastbound', 'Westbound'])
})

const peak = { weekday: [{ from: 360, to: 540, everyMin: 10 }], saturday: 'none', sunday: 'none' } as const
const schedule = () => JSON.parse(JSON.stringify(peak))
test('a schedule is set for one direction, or for all of them at once', () => {
  const one = after((draft) => transit.setSchedule(draft, 'r15', { direction: 0, pattern: 0 }, schedule()))
  const route = one.transitRoutes.r15!
  assert.deepEqual(transit.patternsOf(route).map((pattern) => transit.scheduleOf(route, pattern).weekday), [peak.weekday, sampleProject().transitRoutes.r15!.schedule.weekday])
  const all = after((draft) => transit.setSchedule(draft, 'r15', transit.WHOLE, schedule()), one)
  assert.deepEqual([all.transitRoutes.r15!.schedule, ...transit.patternsOf(all.transitRoutes.r15!).map((pattern) => pattern.schedule)], [peak, undefined, undefined])
})
test('a speed nobody changed goes with the mode', () => {
  const rail = after((draft) => {
    draft.transitRoutes.r15!.speedMph = 14
    transit.setMode(draft, 'r15', 'lightRail')
    transit.setMode(draft, 'r0', 'lightRail')
  })
  assert.deepEqual([rail.transitRoutes.r15!.speedMph, rail.transitRoutes.r0!.speedMph], [20, 12])
})
test('cost counts both directions, and is the same with a path for each', () => {
  const project = sampleProject()
  const cost = transit.costOf(project, project.transitRoutes.r15!)
  const miles = lengthMi((project.features['colfax-path'] as RouteFeature).path)
  // 6 a.m. to 10 p.m. every 15 minutes: 64 trips each way at 12 miles per hour, 5 minutes of layover each.
  near(cost.perDay.weekday.trips, 128)
  near(cost.perDay.weekday.cost, 128 * (miles / 12 + 5 / 60) * 150)
  const own = after((draft) => transit.setOwnReturn(draft, 'r15', true))
  near(transit.costOf(own, own.transitRoutes.r15!).perYear.cost, cost.perYear.cost, 1e-3)
  const dearer = after((draft) => { draft.transitRoutes.r15!.costPerHour = 300 })
  near(transit.costOf(dearer, dearer.transitRoutes.r15!).perYear.cost, cost.perYear.cost * 2, 1e-3)
})

test('new stops replace the old ones but use what is already there', () => {
  const at = (lng: number): LngLat => [lng, 39.7402]
  const places = [{ at: at(-105.0251), name: 'Federal' }, { at: at(-104.9874), name: 'Broadway' }, { at: at(-104.97), name: 'Franklin' }, { at: at(-104.9403), name: null }]
  const project = after((draft) => transit.setStops(draft, 'r15', new Map([['colfax-path', places]])))
  const [out] = transit.patternsOf(project.transitRoutes.r15!)
  const stops = transit.stopsOf(project, out!)
  assert.deepEqual(stops.map((id) => project.features[id]!.name), ['Colfax & Federal', 'Colfax & Broadway', 'Franklin', 'Stop 1'])
  // The other route still uses Broadway; nobody used York anymore.
  assert.equal(project.features['s-york'], undefined)
  assert.ok(transit.patternsOf(project.transitRoutes.r0!)[0]!.stopIds.includes('s-broadway'))
  const none = after((draft) => transit.setStops(draft, 'r15', new Map([['colfax-path', []]])), project)
  assert.deepEqual(transit.patternsOf(none.transitRoutes.r15!).map(({ stopIds }) => stopIds), [[], []])
  assert.ok(none.features['s-broadway'])
})
test('a point put on a path becomes a stop, and one dragged away is no longer on it', () => {
  const joined = after((draft) => {
    draft.features['note-point'] = { type: 'point', id: 'note-point', name: 'Race', at: [-104.965, 39.7402], role: null }
    transit.linkStop(draft, 'note-point')
    draft.features.site = { type: 'point', id: 'site', name: 'Union Station', at: [-104.964, 39.7402], role: 'site' }
    transit.linkStop(draft, 'site')
  })
  assert.equal((joined.features['note-point'] as { role: string }).role, 'stop')
  assert.deepEqual(transit.stopsOf(joined, transit.patternsOf(joined.transitRoutes.r15!)[0]!), ['s-federal', 's-broadway', 'note-point', 's-york'])
  const left = after((draft) => {
    ;(draft.features['s-york'] as { at: LngLat }).at = [-104.9598, 39.75]
    transit.linkStop(draft, 's-york')
  }, joined)
  assert.deepEqual(transit.stopsOf(left, transit.patternsOf(left.transitRoutes.r15!)[0]!), ['s-federal', 's-broadway', 'note-point'])
})
test('stops the path no longer passes are found', () => {
  const project = after((draft) => { (draft.features['colfax-path'] as RouteFeature).path = [[-105.0251, 39.7402], [-104.98, 39.7402]]; (draft.features['colfax-path'] as RouteFeature).waypoints = [0, 1] })
  assert.deepEqual(transit.strayStops(project, project.transitRoutes.r15!), ['s-york'])
})
