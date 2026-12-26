import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lostTrips, paratransitCase, USUAL_DEMAND, type ParatransitBase, type ParatransitChange } from '../src/engines/paratransit.ts'
import { shareReader, TRACT_CELLS } from '../src/engines/profile.ts'

const BASE: ParatransitBase = { trips: 120_000, perRevenueHour: 1.9, perHour: 115, vehicles: 34, sqMi: 120 }
const NONE: ParatransitChange = { sqMi: 120, gained: 0, lostHomes: 0, lostJobs: 0, keepsRiders: false, growth: 1 }
const round = ({ trips, perRevenueHour, revenueHours, cost, vehicles, perTrip }: ReturnType<typeof paratransitCase>) =>
  [Math.round(trips), Number(perRevenueHour.toFixed(4)), Math.round(revenueHours), Math.round(cost), vehicles, Number(perTrip!.toFixed(2))]

test('without a change, everything is as the agency counted it', () => {
  for (const elasticity of [0, -0.1, -0.3]) assert.deepEqual(round(paratransitCase(BASE, NONE, 1, elasticity)), [120_000, 1.9, 63_158, 7_263_158, 34, 60.53])
})

test('a larger area brings trips and takes productivity', () => {
  const wider = { ...NONE, sqMi: 138, gained: 0.1 }
  const { response, productivity } = USUAL_DEMAND
  assert.deepEqual(response.map((one, i) => round(paratransitCase(BASE, wider, one, productivity[i]!))), [
    [121_200, 1.8736, 64_687, 7_439_036, 35, 61.38],
    [126_000, 1.8476, 68_196, 7_842_497, 37, 62.24],
    [132_000, 1.822, 72_449, 8_331_583, 40, 63.12],
  ])
})

test('a trip is lost with either of its ends, unless today\'s riders keep theirs', () => {
  const smaller = { ...NONE, lostHomes: 0.1, lostJobs: 0.2 }
  assert.ok(Math.abs(lostTrips(smaller) - 0.28) < 1e-12)
  assert.equal(Math.round(paratransitCase(BASE, smaller, 0.5, -0.2).trips), 86_400)
  assert.equal(paratransitCase(BASE, { ...smaller, keepsRiders: true }, 0.5, -0.2).trips, 120_000)
})

test('growth changes trips and not productivity', () => {
  const { trips, perRevenueHour, perTrip } = paratransitCase(BASE, { ...NONE, growth: 1.02 ** 10 }, 0.5, -0.2)
  assert.deepEqual([Math.round(trips), perRevenueHour, Number(perTrip!.toFixed(2))], [146_279, 1.9, 60.53])
})

// Buffalo, 2024: a study modeled the hours at distances of 0.75, 1.5 and 3 miles, with 14 and 24 percent more people inside. It
// found 1.22 and 1.43 times those of today. docs/methods/paratransit.md.
test('the hours come out as a published study modeled them', () => {
  const buffalo = { ...BASE, sqMi: 262 }
  const hours = (sqMi: number, gained: number) => paratransitCase(buffalo, { ...NONE, sqMi, gained }, 1, -0.2).revenueHours / paratransitCase(buffalo, { ...NONE, sqMi: 262 }, 1, -0.2).revenueHours
  assert.deepEqual([hours(367, 0.14), hours(518, 0.24)].map((one) => Number(one.toFixed(3))), [1.219, 1.421])
})

test('no area is no paratransit, and no area today is nothing to go by', () => {
  assert.deepEqual(paratransitCase(BASE, { ...NONE, sqMi: 0, lostHomes: 1, lostJobs: 1 }, 1, -0.1), { trips: 0, perRevenueHour: 0, revenueHours: 0, cost: 0, vehicles: 0, perTrip: null })
  assert.throws(() => paratransitCase({ ...BASE, sqMi: 0 }, NONE, 1, -0.1))
})

test('difficulty walking is the share of ten ages of both sexes', () => {
  const ages = [4, 7, 10, 13, 16, 20, 23, 26, 29, 32]
  const cells = TRACT_CELLS.filter((cell) => cell.startsWith('B18105_'))
  assert.equal(cells.length, 11)
  const row = cells.map((cell) => { const number = Number(cell.slice(7, 10)); return number === 1 ? 1000 : ages.includes(number) ? 7 : 0 })
  assert.equal(shareReader({ cells, rows: new Map([['08031000100', row.flatMap((value) => [value, null])]]) })('08031000100', 'ambulatory'), 0.07)
})
