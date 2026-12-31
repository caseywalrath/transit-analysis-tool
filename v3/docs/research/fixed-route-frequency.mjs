
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fromPeers, peersOf } from '../../src/engines/ridership.ts'

const { snapshots } = JSON.parse(await readFile(new URL('./fixed-route-frequency-inputs.json', import.meta.url), 'utf8'))
const samples = snapshots.map(({ agency, routes }) => ({
  agency,
  rows: routes.map(([id, number, riders, trips, hours, demand, loop, launched]) => ({
    key: agency + '/' + id, number, riders, trips, hours, demand, isLoop: loop === 1, isRail: false, launched: launched === 1,
  })),
}))

const median = (values) => {
  assert.ok(values.length)
  const ordered = values.toSorted((a, b) => a - b)
  const half = Math.floor(ordered.length / 2)
  return ordered.length % 2 ? ordered[half] : (ordered[half - 1] + ordered[half]) / 2
}

const expectedRoutes = [59, 94, 124, 71, 71]
assert.deepEqual(samples.map(({ rows }) => rows.length), expectedRoutes)
assert.deepEqual(samples.map(({ rows }) => rows.filter(({ launched }) => launched).length), [12, 0, 1, 3, 0])
for (const { rows } of samples) {
  assert.equal(new Set(rows.map(({ key }) => key)).size, rows.length)
  assert.ok(rows.every(({ riders, trips, hours, demand }) => [riders, trips, hours, demand].every(value => Number.isFinite(value) && value > 0)))
}

const elasticity = 0.65
const adjust = (route, peers) => peers.map((peer) => ({
  ...peer, riders: peer.riders * (route.trips / peer.trips) ** (elasticity - 1),
}))
const similar = (route, others) => {
  const found = peersOf(route, others)
  assert.ok(found?.peers.length, 'No peers for ' + route.key)
  return found.peers
}
const methods = {
  current: (route, others) => fromPeers(similar(route, others), route.hours),
  adjustCurrentPeers: (route, others) => fromPeers(adjust(route, similar(route, others)), route.hours),
  adjustDemandPeers: (route, others) => {
    const originals = new Map(others.map((peer) => [peer.key, peer]))
    const chosen = similar({ ...route, trips: 1 }, others.map((peer) => ({ ...peer, trips: 1 })))
    return fromPeers(adjust(route, chosen.map(({ key }) => originals.get(key))), route.hours)
  },
}

function experiment(estimate, route, training) {
  const range = estimate(route, training)
  const doubled = estimate({ ...route, trips: route.trips * 2, hours: route.hours * 2 }, training)
  assert.ok(range.low > 0 && range.low <= range.middle && range.middle <= range.high)
  return { number: route.number, observed: route.riders, ...range, doubling: doubled.middle / range.middle }
}
function metrics(rows) {
  return {
    routes: rows.length,
    medianAbsolutePercentError: median(rows.map(({ observed, middle }) => Math.abs(middle - observed) / observed)) * 100,
    withinFactorTwo: rows.filter(({ observed, middle }) => middle >= observed / 2 && middle <= observed * 2).length,
    inRange: rows.filter(({ observed, low, high }) => low <= observed && observed <= high).length,
    medianDoubling: median(rows.map(({ doubling }) => doubling)),
    doublingOverTwo: rows.filter(({ doubling }) => doubling > 2).length,
    doublingBelowOne: rows.filter(({ doubling }) => doubling < 1).length,
  }
}
function run(estimate) {
  const groups = samples.map(({ agency, rows }) => ({
    agency,
    holdout: rows.map((route) => experiment(estimate, route, rows.filter(({ key }) => key !== route.key))),
    launches: rows.filter(({ launched }) => launched).map((route) => experiment(estimate, route, rows.filter(({ launched }) => !launched))),
  }))
  const launches = groups.flatMap(({ launches }) => launches)
  return {
    agencies: groups.map(({ agency, holdout }) => ({ agency, ...metrics(holdout) })),
    all: metrics(groups.flatMap(({ holdout }) => holdout)),
    launches: metrics(launches),
    launchGroups: groups.filter(({ launches }) => launches.length).map(({ agency, launches }) => ({ agency, ...metrics(launches) })),
    launchRows: groups.flatMap(({ agency, launches }) => launches.map((row) => ({ agency, ...row }))),
  }
}

const current = run(methods.current)
assert.equal(Math.round(current.all.medianAbsolutePercentError), 19, 'The baseline median error differs from the published comparison')
assert.equal(Math.round(100 * current.all.withinFactorTwo / current.all.routes), 94, 'The baseline accuracy differs from the published comparison')
assert.equal(current.launches.withinFactorTwo, 12, 'The baseline launch accuracy differs from the published comparison')
assert.equal(current.launches.inRange, 12)
const doublingTarget = 1.6
const maxDoublingDistance = Math.abs(current.all.medianDoubling - doublingTarget) / 2
const candidates = Object.entries(methods).filter(([name]) => name !== 'current').map(([method, estimate]) => {
  const results = run(estimate)
  const allErrorChange = results.all.medianAbsolutePercentError - current.all.medianAbsolutePercentError
  const agencyErrorChange = results.agencies.map(({ agency, medianAbsolutePercentError }, i) => ({
    agency, points: medianAbsolutePercentError - current.agencies[i].medianAbsolutePercentError,
  }))
  const pass = {
    frequency: Math.abs(results.all.medianDoubling - doublingTarget) <= maxDoublingDistance,
    overallError: allErrorChange <= 1,
    agencyError: agencyErrorChange.every(({ points }) => points <= 3),
    launches: results.launches.withinFactorTwo >= 11,
  }
  return { method, ...results, allErrorChange, agencyErrorChange, pass, recommend: Object.values(pass).every(Boolean) }
})
assert.ok(Math.abs(candidates[1].all.medianDoubling - 2 ** elasticity) < 1e-12)
console.log(JSON.stringify({ current, doublingTarget, maxDoublingDistance, candidates }, null, 2))
