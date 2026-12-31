import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { changed, USUAL_ELASTICITIES } from '../../src/engines/ridership.ts'

const { periods, cases } = JSON.parse(await readFile(new URL('./service-span-inputs.json', import.meta.url), 'utf8'))
const control = new Map(periods.map(({ years, medianRidershipRatio }) => [years, medianRidershipRatio]))

const median = (numbers) => {
  assert.ok(numbers.length)
  const sorted = numbers.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
const HOUR = 3600
const unitWeight = () => 1
function schedule([last, runningSeconds, stops, departures]) {
  assert.ok(departures.length && Number.isFinite(last))
  assert.ok(departures.every(([second, count], i) => Number.isInteger(second) && second >= 0 &&
    Number.isInteger(count) && count > 0 && (i === 0 || second > departures[i - 1][0])))
  const sum = (weight) => departures.reduce((total, [second, count]) => total + count * weight(second), 0)
  const first = departures[0][0]
  assert.ok(last > first && last >= departures.at(-1)[0])
  return {
    first, last, stops, runningSeconds, span: last - first, sum, trips: sum(unitWeight),
    early: sum((second) => Number(second < 6 * HOUR)), late: sum((second) => Number(second >= 21 * HOUR)),
  }
}
const rows = cases.map(([route, years, riders, actual, sharedStops, before, after]) => {
  const old = schedule(before)
  const next = schedule(after)
  const drift = control.get(years)
  assert.ok(riders >= 100 && actual > 0 && drift > 0)
  assert.ok(100 * next.trips >= 115 * old.trips || 115 * next.trips <= 100 * old.trips)
  return { route, years, riders, actual: actual / drift, old, next, sharedStops }
})

function elasticity(rows) {
  const scaled = rows.map(({ old, next, riders, actual }) => [Math.log(next.trips / old.trips), Math.log(actual / riders)])
  return scaled.reduce((sum, [x, y]) => sum + x * y, 0) / scaled.reduce((sum, [x]) => sum + x * x, 0)
}
assert.equal(new Set(rows.map(({ route, years }) => years + '/' + route)).size, rows.length)
const bigSpan = ({ old, next }) => Math.abs(next.span - old.span) > HOUR
const edgeTrips = ({ old, next }) => next.early !== old.early || next.late !== old.late
const spanChanges = rows.filter(bigSpan)
const otherChanges = rows.filter((row) => !bigSpan(row))
const baselineElasticity = [elasticity(rows), elasticity(spanChanges), elasticity(otherChanges)]
assert.deepEqual([rows.length, spanChanges.length, otherChanges.length, rows.filter(({ old, next }) => next.trips > old.trips).length], [50, 10, 40, 13])
assert.deepEqual(baselineElasticity.map((n) => n.toFixed(2)), ['0.65', '1.09', '0.52'])

// Period medians from Boston, Vancouver and the Pace corridor check set the steep
// profile. Retain half of each discount for the milder test.
const STEEP = [[4, 0.50], [5, 0.55], [7, 1], [18, 1], [19.5, 0.75], [22.5, 0.50]]
function steep(second) {
  const hour = second / HOUR
  const index = STEEP.findIndex(([time]) => time >= hour)
  if (index <= 0) return 0.5
  const [from, low] = STEEP[index - 1]
  const [to, high] = STEEP[index]
  return low + (high - low) * (hour - from) / (to - from)
}
const mild = (second) => (1 + steep(second)) / 2
function forecast(riders, before, after) {
  const route = { near: 1, demand: 1, isLoop: false, isRail: false, pace: null }
  return changed(riders, { ...route, trips: before }, { ...route, trips: after }, USUAL_ELASTICITIES)
}
for (const weight of [unitWeight, steep, mild]) {
  const sample = rows[0].old.sum(weight)
  assert.equal(forecast(1000, sample, sample).middle, 1000)
  for (let second = 0; second <= 27 * HOUR; second += 60) assert.ok(weight(second) >= 0.5 && weight(second) <= 1)
}
assert.equal(Math.round(forecast(1000, 40, 44).middle), 1064)
assert.equal(Math.round(forecast(1000, 40, 40 + 4 * steep(23 * HOUR)).middle), 1032)
assert.equal(steep(24 * HOUR + 60), 0.5)

const ordinaryThreshold = ({ old, next }) => 100 * Math.abs(next.trips - old.trips) >= 15 * old.trips
const groups = {
  all: rows, changedEarlyOrLate: rows.filter(edgeTrips),
  spanOverAnHour: spanChanges, other: otherChanges,
  atLeastFifteenPercentOfBefore: rows.filter(ordinaryThreshold),
  atLeastFifteenPercentOfBeforeWithChangedEarlyOrLate: rows.filter(ordinaryThreshold).filter(edgeTrips),
}
function measure(sample, weight) {
  const outcomes = sample.map(({ riders, actual, old, next }) => ({ actual, estimate: forecast(riders, old.sum(weight), next.sum(weight)) }))
  return {
    cases: outcomes.length,
    medianError: median(outcomes.map(({ actual, estimate }) => Math.abs(estimate.middle / actual - 1))) * 100,
    inRange: outcomes.filter(({ actual, estimate }) => estimate.low <= actual && actual <= estimate.high).length,
  }
}
const results = Object.fromEntries(Object.entries(groups).map(([group, sample]) => [group, {
  current: measure(sample, unitWeight), steep: measure(sample, steep), mild: measure(sample, mild),
}]))
const decision = Object.fromEntries(['steep', 'mild'].map((name) => [name,
  results.all[name].medianError <= results.all.current.medianError &&
  results.changedEarlyOrLate[name].medianError < results.changedEarlyOrLate.current.medianError]))
const spanCases = spanChanges.map(({ route, years, old, next, sharedStops, riders, actual }) => ({
  route, years, firstShiftMinutes: (next.first - old.first) / 60, lastShiftMinutes: (next.last - old.last) / 60,
  earlyDelta: next.early - old.early, lateDelta: next.late - old.late, tripsDelta: next.trips - old.trips,
  stopsBefore: old.stops, stopsAfter: next.stops, sharedStops, adjustedRidershipRatio: actual / riders,
  minutesPerTrip: [old, next].map(({ runningSeconds, trips }) => runningSeconds / trips / 60),
}))
console.log(JSON.stringify({
  baselineElasticity,
  slopesByDirection: [elasticity(rows.filter(({ old, next }) => next.trips > old.trips)),
    elasticity(rows.filter(({ old, next }) => next.trips < old.trips))],
  spanSlopeWithoutRoute68: elasticity(spanChanges.filter(({ route, years }) => route !== '68' || years !== '2017-2018')),
  medianNoChangeError: median(rows.map(({ actual, riders }) => Math.abs(riders / actual - 1))) * 100,
  results, decision, spanCases,
}, null, 2))
