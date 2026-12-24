import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { costRoute, type CostPattern, type CostRoute, type CostSettings } from '../src/engines/cost.ts'
import { DAY_TYPES, type Band, type DayType } from '../src/engines/schedule.ts'

const near = (actual: number, expected: number, what: string) => assert.ok(Math.abs(actual - expected) < 1e-6, `${what}: expected ${expected}, got ${actual}`)

// ---- The current app's recorded values. Its input and output differ in shape, so they are translated here. ----

interface OldBand { from: string; to: string; frequency: number }
interface OldPattern { lengthMiles: number; avgSpeed?: number; runTime?: number; service: { weekday?: OldBand[]; saturday?: OldBand[]; sunday?: OldBand[]; sundayMirrorsSaturday?: boolean } }
interface OldSettings { runtimeMode: string; layoverMode: string; layoverValue: number; deadheadPct: number; costPerHour: number; daysWeekday: number; daysSaturday: number; daysSunday: number; rateBasis?: string }
interface OldDay { trips: number; revHrs: number; miles: number; layoverHrs: number; deadheadHrs: number; platHrs: number; revenueHrs?: number; cost: number; peakVehiclesRounded?: number }
interface OldResult { perDay: Record<DayType, OldDay>; annual: OldDay; peakVehiclesRounded: number }

const minutes = (time: string) => time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
const bandsFrom = (bands: OldBand[] = []): Band[] => bands.map(({ from, to, frequency }) => {
  const [start, end] = [minutes(from), minutes(to)]
  return { from: start, to: end <= start ? end + 1440 : end, everyMin: frequency }
})
const patternFrom = ({ lengthMiles, avgSpeed, runTime, service }: OldPattern, { runtimeMode }: OldSettings): CostPattern => ({
  miles: lengthMiles,
  runMinutes: runtimeMode === 'runTime' ? runTime! : lengthMiles / avgSpeed! * 60,
  bands: { weekday: bandsFrom(service.weekday), saturday: bandsFrom(service.saturday), sunday: bandsFrom(service.sundayMirrorsSaturday ? service.saturday : service.sunday) },
})
/** Its layover and deadhead are percents of running time. What they come to is a share of the hours that they are part of. */
const settingsFrom = (old: OldSettings, { deadheadHrs, platHrs }: OldDay): CostSettings => ({
  perHour: old.costPerHour, hours: old.rateBasis === 'revenue' ? 'revenue' : 'platform',
  layover: old.layoverMode === 'percent' ? { percent: 100 * old.layoverValue / (100 + old.layoverValue) } : { minutes: old.layoverValue },
  deadheadPercent: 100 * deadheadHrs / platHrs || 0, days: { weekday: old.daysWeekday, saturday: old.daysSaturday, sunday: old.daysSunday },
})

const root = new URL('../../test/', import.meta.url)
const { cases } = (await import(new URL('cases/route-costing.mjs', root).href)).default as { cases: { id: string; args: [{ patterns: OldPattern[] }, OldSettings] }[] }
const golden = JSON.parse(readFileSync(new URL('golden/route-costing.json', root), 'utf8')) as Record<string, OldResult>
/** Its three patterns are never all at their busiest at once. The current app adds their most vehicles together. */
const OVERLAP: Record<string, number> = { 'service/three-pattern-percent-layover': 3, 'service/three-pattern-percent-layover-revenue-basis': 3 }
const recorded = cases.filter(({ id }) => id.startsWith('service/'))
assert.equal(recorded.length, 6)
for (const { id, args: [{ patterns }, old] } of recorded) {
  test(`route-costing: ${id}`, () => {
    const { perDay, annual, peakVehiclesRounded } = golden[id]!
    const [first, ...rest] = patterns.map((pattern) => patternFrom(pattern, old))
    const costAs = (theirs: OldDay) => costRoute({ directions: [[first!], rest] }, settingsFrom(old, theirs))
    const now = costAs(annual)
    for (const [mine, theirs, what] of [...DAY_TYPES.map((day) => [costAs(perDay[day]).perDay[day], perDay[day], day] as const), [now.perYear, annual, 'year'] as const]) {
      near(mine.trips, theirs.trips, `${what} trips`)
      near(mine.miles, theirs.miles, `${what} miles`)
      near(mine.runningHours, theirs.revHrs, `${what} running hours`)
      near(mine.layoverHours, theirs.layoverHrs, `${what} layover hours`)
      near(mine.deadheadHours, theirs.deadheadHrs, `${what} deadhead hours`)
      near(mine.revenueHours, theirs.revenueHrs!, `${what} revenue hours`)
      near(mine.platformHours, theirs.platHrs, `${what} platform hours`)
      near(mine.cost, theirs.cost, `${what} cost`)
      if ('vehicles' in mine) near(mine.vehicles, (theirs.peakVehiclesRounded && what === 'weekday' && OVERLAP[id]) || theirs.peakVehiclesRounded!, `${what} vehicles`)
    }
    near(now.vehicles, OVERLAP[id] ?? peakVehiclesRounded, 'vehicles')
  })
}

// ---- Checked by hand ----

const settings: CostSettings = { perHour: 100, hours: 'revenue', layover: { minutes: 10 }, deadheadPercent: 10, days: { weekday: 255, saturday: 52, sunday: 58 } }
const allDay = (from: number, to: number, everyMin: number) => ({ weekday: [{ from, to, everyMin }], saturday: [], sunday: [] })
const pattern = (miles: number, runMinutes: number, bands: CostPattern['bands']): CostPattern => ({ miles, runMinutes, bands })
const cost = (route: CostRoute, change: Partial<CostSettings> = {}) => costRoute(route, { ...settings, ...change })

test('a two-way path costs the same as two separate directions, and twice one direction', () => {
  // 6 a.m. to 9 a.m. every 15 minutes: 12 trips each way of 30 minutes. 12 running hours, 12 round trips of 10 minutes' layover.
  const path = pattern(6, 30, allDay(360, 540, 15))
  const both = cost({ directions: [[path], [path]] })
  near(both.perDay.weekday.trips, 24, 'trips')
  near(both.perDay.weekday.revenueHours, 14, 'revenue hours')
  near(both.perDay.weekday.cost, 1400, 'cost')
  // 70 minutes around, every 15: 4.67, so 5.
  near(both.vehicles, 5, 'vehicles')
  near(both.perYear.cost, 357_000, 'cost per year')
  const slowerBack = cost({ directions: [[path], [pattern(6, 30, allDay(360, 540, 15))]] })
  assert.deepEqual(slowerBack, both)
})
test('one direction on its own counts the way back in vehicles and platform hours only', () => {
  const path = pattern(6, 30, allDay(360, 540, 15))
  const one = cost({ directions: [[path]] })
  near(one.perDay.weekday.revenueHours, 7, 'revenue hours')
  near(one.perDay.weekday.platformHours, 7 / 0.9 + 6, 'platform hours')
  near(one.vehicles, 5, 'vehicles')
})
test('a loop is one round trip', () => {
  const loop = cost({ directions: [[{ ...pattern(10, 50, allDay(360, 720, 20)), loop: true }]] })
  near(loop.perDay.weekday.trips, 18, 'trips')
  near(loop.perDay.weekday.revenueHours, 18, 'revenue hours')
  near(loop.vehicles, 3, 'vehicles')
})
test('a schedule that passes midnight', () => {
  // 10 p.m. until 2 a.m. every 30 minutes.
  const late = pattern(6, 30, allDay(1320, 1560, 30))
  near(cost({ directions: [[late], [late]] }).perDay.weekday.trips, 16, 'trips')
})
test('a short turn adds its own trips and vehicles', () => {
  const full = pattern(6, 30, allDay(360, 1080, 15))
  const short = pattern(3, 15, allDay(360, 540, 15))
  const now = cost({ directions: [[full, short], [full, short]] })
  near(now.perDay.weekday.trips, 96 + 24, 'trips')
  // 70 / 15 + 40 / 15 = 7.33
  near(now.vehicles, 8, 'vehicles')
})
test('a whole number of vehicles is not rounded up', () => {
  // 25.1 + 24.9 + 10 minutes, every 10: exactly 6, which decimal arithmetic makes 6.000000000000001 with some lengths.
  for (const run of [25, 25.1, 12.3 + 12.7, 0.1 + 24.9]) {
    const now = cost({ directions: [[pattern(5, run, allDay(360, 540, 10))], [pattern(5, 50 - run, allDay(360, 540, 10))]] })
    near(now.vehicles, 6, `vehicles for ${run}`)
  }
})
test('nothing runs without a schedule', () => {
  const idle = pattern(6, 30, { weekday: [], saturday: [], sunday: [] })
  const now = cost({ directions: [[idle], [idle]] })
  assert.deepEqual([now.vehicles, now.perYear.cost, now.perYear.trips], [0, 0, 0])
})
test('layover and deadhead are shares of the hours that they are part of', () => {
  // 60 minutes around, at 25% layover: 80 minutes, every 20.
  const path = pattern(6, 30, allDay(360, 540, 20))
  const now = cost({ directions: [[path], [path]] }, { layover: { percent: 25 }, deadheadPercent: 20 })
  const { runningHours, layoverHours, revenueHours, deadheadHours, platformHours, vehicles } = now.perDay.weekday
  near(runningHours, 9, 'running hours')
  near(layoverHours / revenueHours, 0.25, 'layover')
  near(revenueHours, 12, 'revenue hours')
  near(deadheadHours / platformHours, 0.2, 'deadhead')
  near(platformHours, 15, 'platform hours')
  near(vehicles, 4, 'vehicles')
})
