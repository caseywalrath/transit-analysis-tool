import assert from 'node:assert/strict'
import { test } from 'node:test'
import { serviceLevels, targetFor } from '../src/project/serviceLevels.ts'
import { frequencies, shadeOf } from '../src/analyses/shades.ts'
import { minutesSupported, supportedBy } from '../src/engines/demand.ts'
import { milesByHour, naming, serviceAlong, sharedStreets, streetService, type AllDay, type StreetRun } from '../src/engines/sharedStreets.ts'
import { limitsOf } from '../src/project/assumptions.ts'

const run: StreetRun = { route: '1', way: '0', kind: 'bus', path: [[0, 0], [0.01, 0]], starts: [1380, 1395, 1500], minutes: 0 }
const levels = (metric: AllDay, runs = [run]) => sharedStreets(runs, [], undefined, { metric })

test('Overnight trips retain the service day and distinguish elapsed span from hours with trips', async () => {
  for (const [metric, expected] of [['first', '23:00'], ['last', '1:00 +1'], ['span', 120], ['active', 2], ['trips', 3]] as const) {
    const streets = await levels(metric)
    assert.equal(streets.length, 1)
    assert.equal(serviceLevels({ metric }).text(streets[0]!), expected)
  }
})

test('Service days combine directions and distinguish a shifted day from an added day', async () => {
  const [street] = await levels('days', [
    { ...run, isBefore: true, days: ['weekday', 'saturday'] },
    { ...run, days: ['weekday'] },
    { ...run, way: '1', path: [...run.path].reverse(), days: ['sunday'] },
  ])
  assert.ok(street)
  const days = serviceLevels({ metric: 'days' })
  assert.equal(days.text(street, true), 'Weekday + Sat')
  assert.equal(days.text(street), 'Weekday + Sun')
  assert.equal(days.changes[days.change(street)], 'Days shifted')
  assert.equal(days.changes[days.change({ ...street, level: 7 })], 'Days added')
})

test('Earlier first trip and later last trip improve service, missing trips stay distinct', async () => {
  const runs = [run, { ...run, isBefore: true, starts: [1400, 1450] }]
  for (const [metric, expected] of [['first', 'Earlier'], ['last', 'Later']] as const) {
    const [street] = await levels(metric, runs)
    assert.ok(street)
    const scale = serviceLevels({ metric })
    assert.equal(scale.changes[scale.change(street)], expected)
    assert.equal(scale.changes[scale.change({ ...street, level: null })], 'Gone')
    assert.equal(scale.changes[scale.change({ ...street, oldLevel: null })], 'New')
  }
})

test('A street with trips both ways is as good as its worse direction', async () => {
  const back = { ...run, way: '1', path: [...run.path].reverse(), starts: [360, 420, 1080] }
  const there = { ...run, starts: [300, 420, 1200] }
  for (const [metric, expected] of [['first', '6:00'], ['last', '18:00'], ['span', 720], ['active', 3], ['trips', 6]] as const) {
    const [street, ...others] = await levels(metric, [there, back])
    assert.ok(street && !others.length)
    assert.equal(serviceLevels({ metric }).text(street), expected)
  }
})

test('A frequency target starts at the standard of the project, and says when it is judged', () => {
  const standard = (every: number) => ({ id: String(every), name: '', every, from: 360, to: 1320, perHour: null })
  assert.deepEqual([targetFor({}), targetFor({ standards: [standard(30), standard(12)] })], [15, 12])
  assert.equal(serviceLevels({ metric: 'standard', time: 'Midday' }).heading, 'Frequency target, Midday')
  assert.equal(serviceLevels({ metric: 'standard' }).heading, 'Frequency target, best of day')
})

test('A 10 minute frequency target includes exactly 10 minutes and compares pass or fail', () => {
  const target = serviceLevels({ metric: 'standard', target: 10 })
  const street = { routes: [], paths: [], miles: 1, before: 11, every: 10 }
  assert.equal(target.text(street), 'Every 10 min or better')
  assert.equal(target.changes[target.change(street)], 'Now meets')
  assert.equal(target.changes[target.change({ ...street, before: 9 })], 'Same')
  assert.equal(target.changes[target.change({ ...street, before: 10, every: 11 })], 'No longer meets')
})

test('Supported service requires both local thresholds, then either density qualifies', () => {
  const usual = limitsOf({})
  for (const tenMinute of [{ homes: 18 }, { jobs: 20 }, { homes: 12, jobs: 20 }, { homes: 18, jobs: 13 }]) {
    assert.deepEqual(limitsOf({ tenMinute }), usual)
  }
  const limits = limitsOf({ tenMinute: { homes: 18, jobs: 20 } })
  assert.deepEqual(limits.slice(1), usual)
  assert.deepEqual([supportedBy(18, 0, limits), supportedBy(0, 20, limits), supportedBy(17, 19, limits)], [0, 0, 1])
  assert.deepEqual(shadeOf('supported', true).labels, ['Supports every 10 min or better', 'Supports every 15 min', 'Supports every 30 min', 'Supports every 60 min', 'Supports less often'])
  assert.deepEqual(frequencies(true).map((_, i) => minutesSupported(i, true)), [10, 15, 30, 60, null])
  assert.deepEqual(frequencies().map((_, i) => minutesSupported(i)), [15, 30, 60, null])
})

const LONG: StreetRun = { route: '1', way: '0', kind: 'bus', path: [[0, 0], [0.02, 0]], starts: [540, 555, 570, 585, 600], minutes: 20 }
const sum = (all: readonly { minutes: number }[]) => all.reduce((total, { minutes }) => total + minutes, 0)
test('What trips run is on the street that stands for them, and none of it is lost', async () => {
  // The second runs along the first half of the first, and the third only in the evening.
  const other: StreetRun = { ...LONG, route: '2', path: [[0, 0.0001], [0.01, 0.0001]], starts: [545, 575], minutes: 10 }
  const evening: StreetRun = { ...LONG, route: '3', path: [[0, 0.01], [0.02, 0.01]], starts: [1200], minutes: 30 }
  const late: StreetRun = { ...LONG, route: '4', starts: [1200], minutes: 20 }
  const { streets, ridden, idle, all } = await streetService([LONG, other, evening, late], [{ from: 540, to: 600 }])
  assert.deepEqual(streets.map(({ routes }) => routes.join()).sort(), ['1', '1,2'])
  const shared = ridden[streets.findIndex(({ routes }) => routes.length === 2)]!
  assert.deepEqual(shared.map(({ route }) => route).sort(), ['1', '2', '4'])
  assert.ok(Math.abs(shared.find(({ route }) => route === '1')!.minutes - 50) < 6 && Math.abs(shared.find(({ route }) => route === '2')!.minutes - 20) < 0.01)
  // One that only runs later is counted on the street, and on its own street it is not at this time.
  assert.deepEqual(idle.map(({ route, minutes }) => [route, Math.round(minutes)]), [['3', 30]])
  assert.ok(Math.abs(sum(ridden.flat()) + sum(idle) - sum(all)) < 1e-6 && Math.abs(sum(all) - (100 + 20 + 30 + 20)) < 1e-6)
})
test('An area leaves out the streets outside it', async () => {
  const half = [[[[-0.001, -0.01], [0.01, -0.01], [0.01, 0.01], [-0.001, 0.01], [-0.001, -0.01]]]] as [number, number][][][]
  const [whole, cut] = [await streetService([LONG], [{ from: 540, to: 600 }]), await streetService([LONG], [{ from: 540, to: 600 }], undefined, { within: half })]
  assert.ok(Math.abs(cut.streets[0]!.miles / whole.streets[0]!.miles - 0.5) < 0.05)
  assert.ok(Math.abs(sum(cut.ridden.flat()) / sum(whole.ridden.flat()) - 0.5) < 0.05)
  assert.equal(sum(cut.all), sum(whole.all))
})
const each = (every: number, from = 360, to = 1320) => Array.from({ length: Math.ceil((to - from) / every) }, (_, i) => from + i * every)
test('A corridor has the trips of all transit routes along it, each way by itself', () => {
  const MIDDAY = [{ from: 540, to: 900 }]
  const line: [number, number][] = [[0, 0], [0.04, 0]]
  const bus = (route: string, path: [number, number][], starts: number[], way = '0'): StreetRun => ({ route, way, kind: 'bus', path, starts, minutes: 0 })
  const all = [
    bus('1', [[-0.02, 0], [0.06, 0]], each(30)), bus('1', [[0.06, 0], [-0.02, 0]], each(60), '1'),
    // It leaves after three quarters of the corridor.
    bus('2', [[-0.01, 0.0001], [0.03, 0.0001], [0.03, 0.02]], each(30, 375)),
    // Across it, and along the next street.
    bus('X', [[0.02, -0.02], [0.02, 0.02]], each(5)), bus('N', [[0, 0.002], [0.04, 0.002]], each(5)),
  ]
  const { miles, ways: [there, back], routes } = serviceAlong(line, all, MIDDAY, 15)
  assert.ok(Math.abs(miles - 0.04 * 69.1) < 0.02)
  assert.deepEqual(routes.map(({ id }) => id), ['1', '2'])
  assert.ok(Math.abs(routes[1]!.miles / miles - 0.75) < 0.03)
  // Half of it or more has a trip every 15 minutes, and the rest one every 30.
  assert.deepEqual([there!.every, there!.best, there!.worst, there!.trips], [15, 15, 30, 64])
  assert.ok(Math.abs(there!.meets! - 0.75) < 0.03)
  assert.deepEqual([there!.first, there!.last], [360, 1305])
  assert.deepEqual([back!.every, back!.first, back!.last, back!.trips, back!.meets], [60, 360, 1260, 16, 0])
  // Drawn the other way, it is the same corridor.
  assert.deepEqual(serviceAlong([...line].reverse(), all, MIDDAY, 15).ways.map((way) => way!.every), [60, 15])
  // Where most of it has no trip, there is no frequency to name.
  const short = serviceAlong(line, [bus('3', [[0, 0], [0.01, 0]], each(15))], MIDDAY).ways[0]!
  assert.deepEqual([short.every, short.best, short.worst, short.first, short.trips], [null, 15, null, null, 0])
  assert.deepEqual(serviceAlong(line, [all[3]!], MIDDAY), { miles, ways: [null, null], routes: [] })
})
test('A corridor leaves out what does not run along it', async () => {
  const across: StreetRun = { ...LONG, route: 'X', path: [[0.01, -0.01], [0.01, 0.01]] }
  const { streets, idle } = await streetService([LONG, across], [{ from: 540, to: 600 }], undefined, { along: [[[0, 0], [0.01, 0]]] })
  const whole = (await sharedStreets([LONG], [{ from: 540, to: 600 }]))[0]!.miles
  assert.deepEqual(streets.map(({ routes }) => routes.join()), ['1'])
  assert.ok(Math.abs(streets[0]!.miles / whole - 0.5) < 0.05)
  assert.deepEqual(idle, [])
})
test('A street has the name of the closest one along it, the longest first', () => {
  const { add, names } = naming([[[[0, 0], [0.04, 0]]], [[[0, 0.05], [0.04, 0.05]]]])
  add([{ name: 'Main Street', path: [[-0.01, 0.0001], [0.025, 0.0001]] }, { name: 'Side Street', path: [[0, 0.0003], [0.04, 0.0003]] }])
  // Given later, and across it.
  add([{ name: 'High Street', path: [[0.025, 0], [0.05, 0]] }, { name: 'Cross Street', path: [[0.02, -0.01], [0.02, 0.01]] }])
  // The second shares a street for a small part only.
  add([{ name: 'Yard Road', path: [[0, 0.05], [0.008, 0.05]] }])
  assert.deepEqual(names(), [['Main Street', 'High Street'], []])
})
test('Each hour has the miles of street with trips in it, by how often they come together', async () => {
  const hours = await milesByHour([LONG])
  const miles = (await sharedStreets([LONG], [{ from: 540, to: 660 }]))[0]!.miles
  assert.equal(hours.length, 11)
  assert.ok(hours.slice(0, 9).every((one) => one.every((value) => value === 0)))
  assert.ok(Math.abs(hours[9]!.reduce((all, one) => all + one, 0) - miles) < 0.01 && hours[9]![1]! > 0)
})
test('The classes of every measure are in order from the best', () => {
  assert.deepEqual(serviceLevels().best, [0, 1, 2, 3, 4])
  assert.deepEqual(serviceLevels({ metric: 'last' }).best, [4, 3, 2, 1, 0])
  assert.deepEqual([...serviceLevels({ metric: 'days' }).best].sort(), [0, 1, 2, 3, 4, 5, 6])
})
