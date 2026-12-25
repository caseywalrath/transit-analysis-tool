import assert from 'node:assert/strict'
import { test } from 'node:test'
import { serviceLevels, targetFor } from '../src/project/serviceLevels.ts'
import { frequencies, minutesSupported, shadeOf } from '../src/analyses/shades.ts'
import { supportedBy } from '../src/engines/demand.ts'
import { sharedStreets, type AllDay, type StreetRun } from '../src/engines/sharedStreets.ts'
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
  assert.deepEqual(shadeOf('supported', true).labels, frequencies(true))
  assert.deepEqual(frequencies(true).map((_, i) => minutesSupported(i, true)), [10, 15, 30, 60, null])
  assert.deepEqual(frequencies().map((_, i) => minutesSupported(i)), [15, 30, 60, null])
})
