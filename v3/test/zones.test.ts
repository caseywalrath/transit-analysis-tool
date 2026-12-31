// The dispatcher against zones in operation, as docs/methods/demand-response-vehicles.md tells it. The figures in fixtures/zones.json are
// those of their sources, and what follows from them is worked out here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fleetFor, rideLimit, servedBy, USUAL_RIDE } from '../src/engines/dispatch.ts'
import { seedsFor } from '../src/data/microtransit.ts'
import { rulesFor, square } from './fixtures/squareZone.ts'

interface Amount { per: 'year' | 'month' | 'week' | 'weekday'; value: number }
interface Zone {
  name: string; agency: string; software: string | null; period: string; sqMi: number
  /** On a weekday, a Saturday and a Sunday. */
  hours: [number, number, number] | null
  trips: Amount | null; revenueHours: Amount | null; tripsPerRevenueHour: number | null
  /** In service at once. */
  vehicles: number | null
  averageWaitMin: number | [number, number] | null
  source: string; page: string; note: string | null
}
const zones = JSON.parse(readFileSync(new URL('./fixtures/zones.json', import.meta.url), 'utf8')) as Zone[]
const [WEEKDAYS, SATURDAYS, SUNDAYS] = [255, 52, 58]
/** Where a source does not say how long a day is, only how much happens in an hour matters. */
const UNKNOWN_HOURS: [number, number, number] = [12, 0, 0]

function operated({ hours, trips, revenueHours, tripsPerRevenueHour, vehicles }: Zone) {
  const [weekday, saturday, sunday] = hours ?? UNKNOWN_HOURS
  const open = weekday * WEEKDAYS + saturday * SATURDAYS + sunday * SUNDAYS
  const perHour = ({ per, value }: Amount) => value / { year: open, month: open / 12, week: weekday * 5, weekday }[per]
  const tripsPerHour = trips ? perHour(trips) : tripsPerRevenueHour! * vehicles!
  // The average over all hours of service.
  const inService = revenueHours ? perHour(revenueHours) : trips && tripsPerRevenueHour ? tripsPerHour / tripsPerRevenueHour : vehicles!
  return { weekday, trips: Math.round(tripsPerHour * weekday), inService }
}
const median = (values: readonly number[]) => { const sorted = [...values].sort((a, b) => a - b); return (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2 }

test('every figure has a source and a page, and there are enough zones and agencies', () => {
  assert.ok(zones.every(({ source, page }) => source.startsWith('https://') && /\d/.test(page)))
  assert.ok(zones.length >= 12 && new Set(zones.map(({ agency }) => agency)).size >= 4 && new Set(zones.map(({ software }) => software)).size >= 3)
})

test('adaptive days keep the original replay and use the daily request thresholds', async () => {
  const all = seedsFor(1)
  assert.deepEqual(all.slice(0, 3), [1, 2, 3])
  assert.equal(new Set(all).size, 10)
  assert.ok(!all.includes(9))
  assert.deepEqual([499, 499.5, 500, 1000, 1001, 2000, 2001].map((n) => seedsFor(n).length), [10, 7, 7, 7, 5, 5, 3])
})

test('short detours respect both passenger and project limits', () => {
  const short = { ...USUAL_RIDE, shortDetours: true }
  assert.deepEqual([4, 10, 20].map((minutes) => rideLimit(minutes, short)), [6, 15, 25])
  assert.deepEqual([4, 10, 20].map((minutes) => rideLimit(minutes, USUAL_RIDE)), [11, 20, 35])
  assert.equal(rideLimit(10, { ...short, rideShare: 1, rideExtra: 2 }), 12)
})

test('the vehicles in service of zones in operation', async () => {
  const found = await Promise.all(zones.map(async (zone) => {
    const { weekday, trips, inService } = operated(zone)
    const rules = rulesFor(zone.sqMi)
    const all = seedsFor(1).map((seed) => square(zone.sqMi, trips, seed, 360, 360 + weekday * 60))
    const days = all.slice(0, seedsFor(trips).length)
    const waitFor = (sample: typeof days) => servedBy(Math.max(1, Math.round(inService)), sample, rules).averageWait
    const simulated = (await fleetFor(days, rules))!.vehicles
    const wait = waitFor(days)
    const shortDays = days.map((day) => day.map((request) => ({ ...request, shortDetours: true })))
    const shortFleet = (await fleetFor(shortDays, rules))!.vehicles
    const shortWait = waitFor(shortDays)
    if (days.length < all.length) {
      assert.equal(simulated, (await fleetFor(all, rules))!.vehicles, zone.name)
      assert.equal(Math.round(wait), Math.round(waitFor(all)), zone.name)
    }
    const reported = zone.averageWaitMin === null ? null : typeof zone.averageWaitMin === 'number' ? zone.averageWaitMin : (zone.averageWaitMin[0] + zone.averageWaitMin[1]) / 2
    return { name: zone.name, trips, inService, simulated, reported, wait, shortFleet, shortWait }
  }))
  // Same square zones and demand draws, with only the public ride limit changed.
  assert.deepEqual(found.map(({ shortFleet, shortWait }) => [shortFleet, Math.round(shortWait)]), [
    [15, 16], [15, 15], [2, 13], [9, 15], [2, 7], [3, 9], [1, 9],
    [5, 8], [1, 2], [1, 3], [8, 8], [3, 4], [3, 7], [4, 12],
  ])
  // The rows of the table on the page.
  assert.deepEqual(found.map(({ name, trips, inService, simulated, wait }) => [name, trips, Number(inService.toFixed(1)), simulated, Number(wait.toFixed(0))]), [
    ['RIDE', 800, 11.9, 13, 14], ['GoGastonia', 589, 11.6, 13, 14], ['Smart Shuttle', 66, 1.3, 2, 12], ['SmartRide NE', 81, 3.3, 7, 15], ['QuickRide', 57, 2.5, 2, 7],
    ['MetGo', 102, 2.8, 3, 8], ['Bay Transit Express', 20, 1, 1, 8], ['Springbank Hill', 326, 4.9, 4, 7], ['Ride On Flex, Rockville', 10, 1, 1, 2], ['Ride On Flex, Wheaton-Glenmont', 23, 1.8, 1, 3],
    ['Southern Salt Lake County', 316, 11.1, 7, 7], ['DC Neighborhood Connect, Northeast', 122, 6, 2, 4], ['DART Connect', 107, 3, 3, 7], ['Go2', 61, 3, 3, 12],
  ])
  const ratios = found.map(({ simulated, inService }) => simulated / inService)
  assert.equal(median(ratios).toFixed(2), '1.00')
  const small = found.filter(({ inService }) => inService <= 8)
  assert.deepEqual([small.filter(({ simulated, inService }) => Math.abs(simulated - inService) <= 1).length, small.length], [9, 11])
  assert.equal(median(found.flatMap(({ reported, wait }) => (reported === null ? [] : [wait - reported]))).toFixed(1), '-4.3')
})
