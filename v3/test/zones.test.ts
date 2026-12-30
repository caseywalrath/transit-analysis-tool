// The dispatcher against zones in operation, as docs/methods/demand-response-vehicles.md tells it. The figures in fixtures/zones.json are
// those of their sources, and what follows from them is worked out here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fleetFor, servedBy } from '../src/engines/dispatch.ts'
import { seedsFor } from '../src/data/microtransit.ts'
import { rulesFor, square, threeDays } from './fixtures/squareZone.ts'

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

test('adaptive days keep the original replay and match ten days on all 14 reference zones', async () => {
  const all = seedsFor(1)
  assert.deepEqual(all.slice(0, 3), [1, 2, 3])
  assert.equal(new Set(all).size, 10)
  assert.ok(!all.includes(9))
  assert.deepEqual([499, 499.5, 500, 1000, 1001, 2000, 2001].map((n) => seedsFor(n).length), [10, 7, 7, 7, 5, 5, 3])
  const errors: number[] = []
  const rows = []
  for (const zone of zones) {
    const { weekday, trips, inService } = operated(zone)
    const rules = rulesFor(zone.sqMi)
    const days = all.map((seed) => square(zone.sqMi, trips, seed, 360, 360 + weekday * 60))
    const sample = days.slice(0, seedsFor(trips).length)
    const wait = (some: typeof days) => servedBy(Math.max(1, Math.round(inService)), some, rules).averageWait
    const row = async (some: typeof days) => [(await fleetFor(some, rules))!.vehicles, Math.round(wait(some))]
    const found = await row(sample)
    if (sample.length < days.length) assert.deepEqual(found, await row(days), zone.name)
    rows.push(found)
    const reported = zone.averageWaitMin
    if (reported !== null) errors.push(wait(sample) - (typeof reported === 'number' ? reported : (reported[0] + reported[1]) / 2))
  }
  assert.deepEqual(rows, [[13,14], [13,14], [2,12], [7,15], [2,7], [3,8], [1,8], [4,7], [1,2], [1,3], [7,7], [2,4], [3,7], [3,12]])
  assert.equal(median(errors).toFixed(1), '-4.3')
})

// Keep the original three-day comparison as a historical baseline.
test('the vehicles in service of zones in operation', async () => {
  const found = await Promise.all(zones.map(async (zone) => {
    const { weekday, trips, inService } = operated(zone)
    const [days, rules] = [threeDays(zone.sqMi, trips, 360, 360 + weekday * 60), rulesFor(zone.sqMi)]
    const reported = zone.averageWaitMin === null ? null : typeof zone.averageWaitMin === 'number' ? zone.averageWaitMin : (zone.averageWaitMin[0] + zone.averageWaitMin[1]) / 2
    return { name: zone.name, trips, inService, simulated: (await fleetFor(days, rules))!.vehicles, reported, wait: servedBy(Math.max(1, Math.round(inService)), days, rules).averageWait }
  }))
  // The rows of the table on the page.
  assert.deepEqual(found.map(({ name, trips, inService, simulated, wait }) => [name, trips, Number(inService.toFixed(1)), simulated, Number(wait.toFixed(0))]), [
    ['RIDE', 800, 11.9, 13, 14], ['GoGastonia', 589, 11.6, 13, 14], ['Smart Shuttle', 66, 1.3, 2, 12], ['SmartRide NE', 81, 3.3, 7, 16], ['QuickRide', 57, 2.5, 2, 7],
    ['MetGo', 102, 2.8, 3, 8], ['Bay Transit Express', 20, 1, 1, 9], ['Springbank Hill', 326, 4.9, 4, 6], ['Ride On Flex, Rockville', 10, 1, 1, 2], ['Ride On Flex, Wheaton-Glenmont', 23, 1.8, 1, 3],
    ['Southern Salt Lake County', 316, 11.1, 7, 7], ['DC Neighborhood Connect, Northeast', 122, 6, 2, 4], ['DART Connect', 107, 3, 2, 6], ['Go2', 61, 3, 3, 12],
  ])
  const ratios = found.map(({ simulated, inService }) => simulated / inService)
  assert.equal(median(ratios).toFixed(2), '1.00')
  const small = found.filter(({ inService }) => inService <= 8)
  assert.deepEqual([small.filter(({ simulated, inService }) => Math.abs(simulated - inService) <= 1).length, small.length], [9, 11])
  assert.equal(median(found.flatMap(({ reported, wait }) => (reported === null ? [] : [wait - reported]))).toFixed(1), '-4.2')
})
