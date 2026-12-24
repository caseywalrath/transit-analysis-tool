import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distFt, lengthMi, type LngLat } from '../src/engines/paths.ts'
import { addFeature } from '../src/project/add.ts'
import { removeItems } from '../src/project/arrange.ts'
import { brokenLinks } from '../src/project/check.ts'
import { createProjectStore } from '../src/project/store.ts'
import * as transit from '../src/project/transit.ts'
import type { Id, PointFeature, Project, RouteFeature } from '../src/project/types.ts'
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
  assert.deepEqual(names(after((draft) => transit.setWays(draft, id, 'both'), project), id), ['Counterclockwise', 'Clockwise'])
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
  const removed = after((draft) => transit.removePattern(draft, 'r15', { direction: null, pattern: 1 }), project)
  assert.deepEqual(removed.transitRoutes, sampleProject().transitRoutes)
})
test('the way back can have its own path, and share one again', () => {
  const project = after((draft) => transit.setWays(draft, 'r15', 'separate'))
  const [out, back] = transit.patternsOf(project.transitRoutes.r15!)
  assert.notEqual(out!.path.featureId, back!.path.featureId)
  assert.equal(transit.waysOf(project.transitRoutes.r15!), 'separate')
  const drawing = project.features[back!.path.featureId] as RouteFeature
  assert.deepEqual([drawing.type, drawing.path[0], drawing.waypoints], ['route', [-104.9403, 39.7402], [0, 16]])
  assert.deepEqual(names(project, 'r15'), ['Eastbound', 'Westbound'])
  const shared = after((draft) => transit.setWays(draft, 'r15', 'both'), project)
  assert.equal(transit.waysOf(shared.transitRoutes.r15!), 'both')
  assert.equal(Object.keys(shared.features).length, Object.keys(sampleProject().features).length)
})
test('a drawing that leads back is the way back; one that goes elsewhere is a pattern', () => {
  const back = after((draft) => transit.addPath(draft, addFeature(draft, { type: 'line', path: [[-104.9403, 39.7415], [-105.0251, 39.7415]] }), 'r15'))
  assert.equal(transit.waysOf(back.transitRoutes.r15!), 'separate')
  assert.deepEqual(names(back, 'r15'), ['Eastbound', 'Westbound'])
  const branch = after((draft) => transit.addPath(draft, addFeature(draft, { type: 'line', path: [[-105.0251, 39.7402], [-104.96, 39.7402], [-104.96, 39.70]] }), 'r15'))
  assert.deepEqual(branch.transitRoutes.r15!.directions.map(({ patterns }) => patterns.map(({ path }) => path.reversed)), [[false, false], [true, true]])
})
test('one way drops the way back and what only it used', () => {
  const own = after((draft) => transit.setWays(draft, 'r15', 'separate'))
  const oneWay = after((draft) => transit.setWays(draft, 'r15', 'one'), own)
  assert.equal(oneWay.transitRoutes.r15!.directions.length, 1)
  assert.equal(Object.keys(oneWay.features).length, Object.keys(sampleProject().features).length)
  assert.deepEqual(names(after((draft) => transit.setWays(draft, 'r15', 'both'), oneWay), 'r15'), ['Eastbound', 'Westbound'])
})

const peak = { weekday: [{ from: 360, to: 540, everyMin: 10 }], saturday: 'none', sunday: 'none' } as const
const schedule = () => JSON.parse(JSON.stringify(peak))
test('a schedule is set for one direction, or for all of them at once', () => {
  const one = after((draft) => transit.setSchedule(draft, 'r15', { direction: 0, pattern: 0 }, schedule()))
  const route = one.transitRoutes.r15!
  assert.deepEqual(transit.patternsOf(route).map((pattern) => transit.scheduleOf(route, pattern).weekday), [peak.weekday, sampleProject().transitRoutes.r15!.schedule.weekday])
  const all = after((draft) => transit.setSchedule(draft, 'r15', transit.WHOLE, schedule()), one)
  assert.deepEqual([all.transitRoutes.r15!.schedule, ...transit.patternsOf(all.transitRoutes.r15!).map((pattern) => pattern.schedule)], [peak, undefined, undefined])
  // One day changes, and each direction keeps its own other days.
  const saturday = after((draft) => transit.setSchedule(draft, 'r15', transit.WHOLE, { saturday: [] }), one).transitRoutes.r15!
  assert.deepEqual(transit.patternsOf(saturday).map((pattern) => transit.scheduleOf(saturday, pattern)), transit.patternsOf(route).map((pattern) => ({ ...transit.scheduleOf(route, pattern), saturday: [] })))
})
test('a run time replaces the speed until the speed is set again', () => {
  const timed = after((draft) => transit.setRunMinutes(draft, 'r15', { direction: 1, pattern: 0 }, 40))
  const minutes = (project: Project) => transit.patternsOf(project.transitRoutes.r15!).map((pattern) => Math.round(transit.runMinutesOf(project, project.transitRoutes.r15!, pattern)))
  assert.deepEqual(minutes(timed), [23, 40])
  const both = after((draft) => transit.setRunMinutes(draft, 'r15', transit.WHOLE, 27), timed)
  assert.equal(Math.round(transit.speedOf(both, both.transitRoutes.r15!)), 10)
  assert.deepEqual(minutes(after((draft) => transit.setSpeed(draft, 'r15', 12), both)), [23, 23])
})
test('a point that is no longer a stop leaves its transit routes', () => {
  const project = after((draft) => transit.setRole(draft, 's-broadway', null))
  assert.deepEqual(transit.patternsOf(project.transitRoutes.r0!).map(({ stopIds }) => stopIds), [['s-alameda'], ['s-alameda']])
  const again = after((draft) => transit.setRole(draft, 's-broadway', 'stop'), project)
  assert.equal(transit.stopsOf(again, transit.patternsOf(again.transitRoutes.r0!)[0]!).length, 2)
})
test('a pattern is named by its first and last stop, and a click finds its drawing', () => {
  const project = after((draft) => transit.setWays(draft, 'r15', 'separate'))
  const route = project.transitRoutes.r15!
  assert.equal(transit.patternName(project, transit.patternsOf(route)[1]!, 0), 'Colfax & York to Colfax & Federal')
  const [out, back] = transit.drawingsOf(route)
  const moved = { ...project, features: { ...project.features, [back!]: { ...project.features[back!]!, path: [[-104.9403, 39.7415], [-105.0251, 39.7415]] } as RouteFeature } }
  assert.deepEqual([transit.drawingAt(moved, route, [-104.98, 39.7403]), transit.drawingAt(moved, route, [-104.98, 39.7414])], [out, back])
  const narrow = { direction: 1, pattern: 3 } as const
  assert.deepEqual([transit.scopeIn(route, narrow), transit.scopeIn({ ...route, directions: [route.directions[0]!] }, narrow)], [{ direction: 1, pattern: 0 }, transit.WHOLE])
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
  // 6 a.m. to 10 p.m. every 15 minutes: 64 trips each way at 12 miles per hour, and 13% of the hours layover.
  near(cost.perDay.weekday.trips, 128)
  near(cost.perDay.weekday.cost, 128 * (miles / 12) / 0.87 * 200)
  const own = after((draft) => transit.setWays(draft, 'r15', 'separate'))
  near(transit.costOf(own, own.transitRoutes.r15!).perYear.cost, cost.perYear.cost, 1e-3)
  const dearer = after((draft) => { draft.transitRoutes.r15!.costPerHour = 400 })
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
test('only a stop put on a path joins it, and one dragged away is no longer on it', () => {
  const joined = after((draft) => {
    const roles = { race: 'stop', 'note-point': null, site: null } as const
    for (const [id, role] of Object.entries(roles)) draft.features[id] = { type: 'point', id, name: id, at: [-104.965, 39.7402], role }
    draft.order.push('race')
    transit.linkStops(draft, Object.keys(roles))
  })
  assert.deepEqual(['note-point', 'site'].map((id) => (joined.features[id] as PointFeature).role), [null, null])
  assert.deepEqual(transit.stopsOf(joined, transit.patternsOf(joined.transitRoutes.r15!)[0]!), ['s-federal', 's-broadway', 'race', 's-york'])
  const left = after((draft) => {
    ;(draft.features['s-york'] as { at: LngLat }).at = [-104.9598, 39.75]
    transit.linkStops(draft, ['s-york'])
  }, joined)
  assert.deepEqual(transit.stopsOf(left, transit.patternsOf(left.transitRoutes.r15!)[0]!), ['s-federal', 's-broadway', 'race'])
})
test('stops the path no longer passes are found', () => {
  const project = after((draft) => { (draft.features['colfax-path'] as RouteFeature).path = [[-105.0251, 39.7402], [-104.98, 39.7402]]; (draft.features['colfax-path'] as RouteFeature).waypoints = [0, 1] })
  assert.deepEqual(transit.strayStops(project, project.transitRoutes.r15!), ['s-york'])
})

test('the way back keeps its own schedule and name when it gets its own path', () => {
  const project = after((draft) => {
    transit.setSchedule(draft, 'r15', { direction: 1, pattern: 0 }, schedule())
    transit.setRunMinutes(draft, 'r15', { direction: 1, pattern: 0 }, 45)
    draft.transitRoutes.r15!.directions[1]!.name = 'Inbound'
  })
  const cost = transit.costOf(project, project.transitRoutes.r15!).perYear.cost
  const separate = after((draft) => transit.setWays(draft, 'r15', 'separate'), project)
  near(transit.costOf(separate, separate.transitRoutes.r15!).perYear.cost, cost, 1e-3)
  assert.equal(separate.transitRoutes.r15!.directions[1]!.name, 'Inbound')
  const back = after((draft) => transit.setWays(draft, 'r15', 'both'), separate).transitRoutes.r15!
  assert.deepEqual([back.directions[1]!.name, back.directions[1]!.patterns[0]!.schedule?.weekday], ['Inbound', peak.weekday])
})
test('a street name is not a number, and notes survive both changes', () => {
  let id: Id = ''
  const project = after((draft) => {
    Object.assign(draft.features.trail!, { name: '16th Street Mall', notes: 'Free', hidden: true })
    id = transit.makeTransitRoute(draft, 'trail')!
  })
  const route = project.transitRoutes[id]!
  assert.deepEqual([route.number, route.name, route.notes, route.hidden], ['', '16th Street Mall', 'Free', true])
  const back = after((draft) => { transit.unmakeTransitRoute(draft, id) }, project).features.trail!
  assert.deepEqual([back.name, back.notes, back.hidden], ['16th Street Mall', 'Free', true])
})
test('a group whose last drawings join a transit route goes', () => {
  const project = after((draft) => {
    removeItems(draft, ['note-point'])
    transit.addPath(draft, 'trail', 'r15')
  })
  assert.deepEqual([project.groups, project.order.includes('ideas')], [{}, false])
})
test('a short turn on separate paths ends at the nearest stop of each', () => {
  const project = after((draft) => {
    transit.setWays(draft, 'r15', 'separate')
    const [, back] = transit.patternsOf(draft.transitRoutes.r15!)
    for (const [id, lng] of [['b-york', -104.96], ['b-federal', -105.02]] as const) {
      draft.features[id] = { type: 'point', id, name: id, at: [lng, 39.7415], role: 'stop' }
      draft.order.push(id)
    }
    back!.stopIds = ['b-york', 'b-federal']
    transit.setRange(draft, 'r15', transit.WHOLE, 'to', 's-york')
  })
  const [out, back] = transit.patternsOf(project.transitRoutes.r15!)
  assert.deepEqual([out!.path.to, back!.path.from, back!.path.to], ['s-york', 'b-york', undefined])
})
test('losing the way out leaves the way back as the only direction', () => {
  const separate = after((draft) => transit.setWays(draft, 'r15', 'separate'))
  const left = after((draft) => removeItems(draft, ['colfax-path']), separate)
  assert.deepEqual(left.transitRoutes.r15!.directions.map(({ id }) => id), [0])
  assert.deepEqual(after((draft) => transit.setWays(draft, 'r15', 'both'), left).transitRoutes.r15!.directions.map(({ id }) => id), [0, 1])
})
test('only patterns that loop save the way back', () => {
  let id = ''
  const loop = after((draft) => { id = transit.makeTransitRoute(draft, addFeature(draft, { type: 'line', path: [[-105, 39.7], [-104.98, 39.7], [-104.98, 39.72], [-105, 39.72], [-105, 39.7]] }))! })
  const mixed = after((draft) => transit.addPath(draft, addFeature(draft, { type: 'line', path: [[-105, 39.7], [-105.1, 39.7]] }), id), loop)
  const hours = (project: Project) => transit.costOf(project, project.transitRoutes[id]!).perDay.weekday
  near(hours(loop).deadheadHours, 0.12 * hours(loop).platformHours)
  const branch = transit.runMinutesOf(mixed, mixed.transitRoutes[id]!, transit.patternsOf(mixed.transitRoutes[id]!)[1]!)
  near(hours(mixed).deadheadHours, hours(mixed).revenueHours * 0.12 / 0.88 + 32 * branch / 60)
})
test('a pattern can belong to one direction only', () => {
  const project = after((draft) => {
    assert.equal(transit.addPattern(draft, 'r15', 1), 1)
    // Added to both, it pairs only where there is something to pair with.
    assert.equal(transit.addPattern(draft, 'r15'), 2)
  })
  const counts = (route = project.transitRoutes.r15!) => route.directions.map(({ patterns }) => patterns.length)
  assert.deepEqual(counts(), [1, 3])
  assert.deepEqual(transit.scopeIn(project.transitRoutes.r15!, { direction: 0, pattern: 2 }), { direction: 0, pattern: 0 })
  assert.deepEqual(transit.scopeIn(project.transitRoutes.r15!, { direction: null, pattern: 2 }), { direction: null, pattern: 2 })
  const removed = after((draft) => transit.removePattern(draft, 'r15', { direction: 1, pattern: 2 }), project)
  assert.deepEqual(counts(removed.transitRoutes.r15!), [1, 2])
})
