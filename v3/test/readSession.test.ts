// The sessions in fixtures/sessions were made with the current app, and the .expected.json files hold what it said about them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { bandsOn, DAY_TYPES, tripsOn, type DayType } from '../src/engines/schedule.ts'
import { brokenLinks } from '../src/project/check.ts'
import { nameOf } from '../src/project/items.ts'
import { sections } from '../src/project/list.ts'
import { OpenError, readProject } from '../src/project/open.ts'
import { isSession, readSession } from '../src/project/readSession.ts'
import { costOf, directionName, milesOf, runMinutesOf, scheduleOf, tripPath } from '../src/project/transit.ts'
import type { Project, RouteFeature, TransitRoute } from '../src/project/types.ts'

interface Expected { name: string; patterns: ({ drawing: string; direction: string; color: string; miles: number; stops: string[] } & Record<DayType, number>)[] }
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(`fixtures/sessions/${name}.json`, import.meta.url), 'utf8'))
const open = (name: string, change = (_: Record<string, never>) => {}) => {
  const data = read(name)
  change(data as Record<string, never>)
  assert.ok(isSession(data))
  return readSession(data, name)
}
const routeNamed = (project: Project, name: string): TransitRoute => Object.values(project.transitRoutes).find((route) => nameOf(route) === name)!
const drawings = ['Cherry Creek Trail', 'Footbridge']

for (const [session, count] of [['drawn', 7], ['from-feed', 1]] as const) {
  test(`transit in the session "${session}" runs as it did`, () => {
    const project = open(session)
    assert.deepEqual(brokenLinks(project), [])
    assert.deepEqual(readProject(JSON.parse(JSON.stringify(project))), project)
    assert.equal(Object.keys(project.transitRoutes).length, count)
    for (const { name, patterns: olds } of (read(`${session}.expected`) as Expected[]).filter((one) => !drawings.includes(one.name))) {
      const route = routeNamed(project, name)
      assert.ok(route, name)
      for (const old of olds) {
        const sides = route.directions.flatMap((direction) => direction.patterns.filter(({ path }) => project.features[path.featureId]!.name === old.drawing).map((pattern) => ({ direction, pattern })))
        assert.equal(sides.length, old.direction === 'Both' ? 2 : 1, `${old.drawing} directions`)
        for (const { pattern } of sides) {
          const schedule = scheduleOf(route, pattern)
          assert.deepEqual(DAY_TYPES.map((day) => tripsOn(bandsOn(schedule, day))), DAY_TYPES.map((day) => old[day]), `${old.drawing} trips`)
          assert.deepEqual(pattern.stopIds.map((id) => project.features[id]!.name).sort(), old.stops.sort(), `${old.drawing} stops`)
          assert.ok(Math.abs(milesOf(project, pattern) / old.miles - 1) < 0.002, `${old.drawing} length`)
        }
      }
    }
  })
}

test('directions run the way their names say, however they were drawn', () => {
  const project = open('drawn')
  const names = (name: string) => routeNamed(project, name).directions.map((direction) => directionName(project, direction))
  assert.deepEqual(names('Blue Line'), ['Northbound', 'Southbound'])
  assert.deepEqual(names('3 Alameda'), ['Eastbound', 'Westbound'])
  assert.deepEqual(names('Circulator'), ['Clockwise'])
  assert.deepEqual(names('Airport Express'), ['Eastbound'])
  const [, southbound] = routeNamed(project, 'Blue Line').directions
  const path = tripPath(project, southbound!.patterns[0]!)
  assert.ok(path[0]![1] > path.at(-1)![1])
  // Neither drawing says which way "Outbound" is, so it keeps its name.
  const feed = open('from-feed')
  assert.deepEqual(routeNamed(feed, 'B1').directions.map((direction) => directionName(feed, direction)), ['Outbound', 'Inbound'])
})

test('three paths make two directions, the short one as a pattern', () => {
  const project = open('drawn')
  const route = routeNamed(project, '3 Alameda')
  assert.deepEqual([route.number, route.name, project.groups[route.groupId!]!.name], ['3', 'Alameda', 'Frequent'])
  assert.deepEqual(route.directions.map(({ patterns }) => patterns.map(({ name, path }) => name ?? project.features[path.featureId]!.name)), [['Alameda EB', 'Alameda EB short'], ['Alameda WB']])
  // 14 miles per hour out and 12 back.
  assert.equal(route.speedMph, 14)
  const [back] = route.directions[1]!.patterns
  assert.ok(Math.abs(runMinutesOf(project, route, back!) - milesOf(project, back!) / 12 * 60) < 1e-9)
})

test('run times, modes and periods past midnight', () => {
  const project = open('drawn')
  const blue = routeNamed(project, 'Blue Line')
  assert.deepEqual([blue.mode, blue.speedMph, blue.directions.map(({ patterns }) => patterns[0]!.runMinutes)], ['lightRail', 20, [22, 25]])
  assert.deepEqual(blue.schedule.weekday, [{ from: 270, to: 1470, everyMin: 15 }])
  const colfax = routeNamed(project, '15 Colfax')
  assert.deepEqual([colfax.schedule.weekday.at(-1), colfax.schedule.sunday], [{ from: 1320, to: 1560, everyMin: 30 }, 'saturday'])
  // 1 to 5 a.m. is the end of one night and the start of the next day. Where two periods overlap, trips come twice as often.
  assert.deepEqual(routeNamed(project, 'Night Owl').schedule.weekday, [
    { from: 180, to: 300, everyMin: 60 }, { from: 1200, to: 1260, everyMin: 30 }, { from: 1260, to: 1320, everyMin: 15 }, { from: 1320, to: 1380, everyMin: 30 }, { from: 1500, to: 1620, everyMin: 60 },
  ])
  assert.deepEqual(routeNamed(project, 'Future Line').schedule, { weekday: [], saturday: 'none', sunday: 'none' })
  assert.ok(costOf(project, colfax).perYear.cost > 0)
})

test('drawings keep their name, color, group and hidden state', () => {
  const project = open('drawn')
  const named = (name: string) => Object.values(project.features).find((feature) => feature.name === name)!
  const { id: _, groupId, ...trail } = named('Cherry Creek Trail') as { path?: unknown } & RouteFeature
  assert.deepEqual([trail.type, trail.look, trail.notes, project.groups[groupId!]!.name], ['line', { color: '#276749', dash: 'dashed' }, 'Paved & lit', 'Ideas'])
  assert.equal((named('Footbridge') as { walkLink?: boolean }).walkLink, true)
  const station = named('Union Station')
  assert.deepEqual([station.hidden, station.look, 'role' in station && station.role], [true, { icon: 'town-hall' }, null])
  assert.deepEqual([named('Downtown').notes, named('Downtown').look], ['Study area', undefined])
  assert.deepEqual([named('City Park').type, named('City Park').look], ['text', { color: '#1a202c', size: 22 }])
  assert.equal((named('Draft') as { text?: string }).text, 'Draft\nNot for release')
  assert.equal(Object.values(project.features).filter(({ type }) => type === 'text').length, 2)
  const broadway = named('Colfax & Broadway')
  assert.deepEqual(['stopCode' in broadway && broadway.stopCode, 'role' in broadway && broadway.role], ['1042', 'stop'])
  // The clicked points of a route that follows streets are found again on its path.
  assert.deepEqual((named('15 Colfax') as RouteFeature).waypoints, [0, 6, 12])
  assert.deepEqual(sections(project).filter(({ rows }) => rows.length).map(({ id, rows }) => [id, rows.map(({ item }) => nameOf(item))]), [
    ['transitRoutes', ['Frequent', 'Airport Express', 'Blue Line', 'Circulator', 'Future Line', 'Night Owl']],
    ['features', ['City Park', 'Draft', 'Union Station', 'Ideas', 'Footbridge']],
  ])
})

test('a transit route labeled with only its number takes the name of its drawing', () => {
  const labeled = (drawing: string, label: string) => {
    const project = open('drawn', (data: { routes?: { properties: { name: string; attributes?: { serviceId?: string } } }[] }) => {
      const { properties } = data.routes!.find((route) => route.properties.name === '15 Colfax')!
      properties.name = drawing
      properties.attributes = { ...properties.attributes, serviceId: label }
    })
    const { number, name } = Object.values(project.transitRoutes).find((route) => route.number === '15' || route.name.includes('Colfax'))!
    return [number, name]
  }
  assert.deepEqual(labeled('15 Colfax', '15'), ['15', 'Colfax'])
  assert.deepEqual(labeled('Colfax', '15'), ['15', 'Colfax'])
  assert.deepEqual(labeled('15', '15'), ['15', ''])
})

test('the first sessions called points stations', () => {
  const project = open('drawn', (data: Record<string, unknown>) => {
    data.version = 1
    data.stations = data.points
    delete data.points
  })
  assert.equal(Object.values(project.features).filter(({ type }) => type === 'point').length, 6)
})

test('anything else is refused', () => {
  for (const data of [null, [], 'x', { version: 4 }, { type: 'FeatureCollection', features: [] }, { format: 'transit-analysis', version: 1, points: [] }]) assert.equal(isSession(data), false)
  const problem = (data: unknown) => { assert.ok(isSession(data)); try { readSession(data, 'x'); return null } catch (error) { return (error as OpenError).problem } }
  assert.equal(problem({ version: 5, points: [] }), 'newer')
  assert.equal(problem({ version: 4, lines: [{ properties: {}, geometry: { type: 'LineString', coordinates: [[1, 2]] } }] }), 'damaged')
  assert.equal(problem({ version: 4, points: [null] }), 'damaged')
  assert.equal(problem({ version: 4, points: [], lines: [] }), null)
})
