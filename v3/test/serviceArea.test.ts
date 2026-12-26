// Corridors around fixed routes, when they are in service, and the gaps between them, against areas worked out by hand.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaSqMi } from '../src/engines/areas.ts'
import { joinAreas } from '../src/engines/clip.ts'
import { MI_PER_DEG, type LngLat } from '../src/engines/paths.ts'
import { corridorOf, fillGaps, lostWithout, overlay } from '../src/engines/serviceArea.ts'
import { allRuns, isPeakOnly, runsEver, runsIn, runsOf } from '../src/engines/serviceHours.ts'

const LAT = 39.74
/** Miles east and north of a place in Denver. */
const at = (east: number, north: number): LngLat => [-104.98 + east / (MI_PER_DEG * Math.cos((LAT * Math.PI) / 180)), LAT + north / MI_PER_DEG]
const close = (found: number, wanted: number, off = 0.005) => assert.ok(Math.abs(found - wanted) <= wanted * off, `${found}, expected ${wanted}`)
const across = (north: number) => [at(-5, north), at(5, north)]
const along = (east: number) => [at(east, -5), at(east, 5)]
const bus = (path: LngLat[], miles = 0.75) => corridorOf('bus', path, [], miles)

test('a bus route has its whole path around it, with round ends', () => {
  close(areaSqMi(bus(across(0))), 10 * 1.5 + Math.PI * 0.75 ** 2)
  close(areaSqMi(bus(across(0), 1.5)), 10 * 3 + Math.PI * 1.5 ** 2)
  // Two that cross share a square.
  close(areaSqMi(joinAreas([...bus(across(0)), ...bus(along(0))])), 2 * (15 + Math.PI * 0.75 ** 2) - 1.5 ** 2)
  // Points on the way change nothing.
  close(areaSqMi(bus([at(-5, 0), at(-2, 0), at(-2, 0), at(1, 0), at(5, 0)])), areaSqMi(bus(across(0))), 1e-4)
})

test('rail counts its stations, and a path of one point is a circle', () => {
  const circle = Math.PI * 0.75 ** 2
  close(areaSqMi(corridorOf('rail', across(0), [at(0, 0)], 0.75)), circle)
  close(areaSqMi(corridorOf('rail', [], [at(0, 0), at(4, 0)], 0.75)), 2 * circle)
  close(areaSqMi(bus([at(0, 0)])), circle)
  close(areaSqMi(bus([at(0, 0), at(0, 0)])), circle)
  assert.deepEqual([bus([]), corridorOf('rail', across(0), [], 0.75)], [[], []])
})

test('a gap that corridors surround is filled up to a size', () => {
  const grid = joinAreas([across(-1), across(1), along(-1), along(1)].flatMap((path) => bus(path)))
  assert.deepEqual(grid.map((rings) => rings.length), [2])
  const filled = fillGaps(grid, 1)
  close(areaSqMi(filled.gaps), 0.25)
  close(areaSqMi(filled.parts), areaSqMi(grid) + areaSqMi(filled.gaps), 1e-9)
  assert.deepEqual(filled.parts.map((rings) => rings.length), [1])
  for (const upTo of [0, 0.2]) assert.deepEqual(fillGaps(grid, upTo), { parts: grid, gaps: [] })
})

test('what lies on its own in a gap is not counted twice', () => {
  const square = (size: number): LngLat[] => [at(-size, -size), at(size, -size), at(size, size), at(-size, size), at(-size, -size)]
  const parts = [[square(3), square(2).toReversed()], [square(1)]]
  // The gap is 16 square miles, less the 4 in the middle.
  close(areaSqMi(parts), 36 - 16 + 4)
  assert.equal(fillGaps(parts, 11.9).gaps.length, 0)
  const filled = fillGaps(parts, 12.1)
  close(areaSqMi(filled.gaps), 12)
  close(areaSqMi(filled.parts), 36)
  assert.equal(filled.parts.length, 1)
})

test('the gap in what lies in a gap is one of its own', () => {
  const square = (size: number): LngLat[] => [at(-size, -size), at(size, -size), at(size, size), at(-size, size), at(-size, -size)]
  // Gaps of 12 and of 1 square mile, one within the other.
  const parts = [[square(3), square(2).toReversed()], [square(1), square(0.5).toReversed()]]
  const both = fillGaps(parts, 12.1)
  close(areaSqMi(both.gaps), 13)
  assert.deepEqual([both.parts.length, both.parts[0]!.length], [1, 1])
  const inner = fillGaps(parts, 1.1)
  close(areaSqMi(inner.gaps), 1)
  close(areaSqMi(inner.parts), areaSqMi(parts) + 1)
  // The one around is filled and the one within is larger, so it stays open.
  const wide = [[square(3), square(2).toReversed()], [square(1.9), square(1.5).toReversed()]]
  const outer = fillGaps(wide, 2)
  close(areaSqMi(outer.gaps), 16 - 3.8 ** 2)
  close(areaSqMi(outer.parts), 36 - 9)
  assert.deepEqual([outer.parts.length, outer.parts[0]!.length], [1, 2])
})

test('one that ends in a gap around a station adds nothing', async () => {
  const loop = bus([at(-2, -1.5), at(2, -1.5), at(2, 1.5), at(-2, 1.5), at(-2, -1.5)])
  // The gap is under 3 square miles, but with the circle in it over that.
  const areas = [loop, corridorOf('rail', [], [at(0, 0)], 0.6), bus([at(-1.9, 0), at(-1.7, 0)])]
  const { all, only } = await overlay(areas)
  const filled = fillGaps(all, 3)
  assert.ok(areaSqMi(only[2]!) > 0.05 && filled.parts.every((rings) => rings.length === 1))
  close(areaSqMi(lostWithout(all, filled.gaps, only[2]!, 3).lost) + 1, 1, 1e-6)
})

const trips = (...times: [from: string, to: string][]) => times.map(([from, to]) => { const [start, end] = [from, to].map((time) => { const [hours, minutes] = time.split(':').map(Number); return hours! * 60 + minutes! }) as [number, number]; return { start, end } })
test('trips are one stretch of service until the break is longer than usual', () => {
  const day = trips(['16:05', '16:45'], ['6:00', '6:40'], ['7:00', '7:40'])
  assert.deepEqual(runsOf(day, 120), [{ from: 360, to: 465 }, { from: 960, to: 1005 }])
  assert.deepEqual(runsOf(day, 600), [{ from: 360, to: 1005 }])
  // A break of exactly this long does not end it. One that ends before it starts is left out.
  assert.deepEqual(runsOf(trips(['6:00', '7:00'], ['9:00', '10:00'], ['23:00', '22:00']), 120), [{ from: 360, to: 600 }])
  // A long trip holds shorter ones that start later.
  assert.deepEqual(runsOf(trips(['6:00', '9:00'], ['6:30', '7:00'], ['10:30', '11:00']), 120), [{ from: 360, to: 660 }])
  // The gap is only between trips. After the last one, service ends with its arrival, however long or short the gap is.
  const commuter = trips(['6:00', '6:45'], ['7:00', '7:45'], ['16:00', '16:45'], ['17:00', '17:45'])
  for (const gap of [15, 120, 480]) assert.equal(runsOf(commuter, gap).at(-1)!.to, 1065)
  assert.deepEqual(runsOf(commuter, 120), [{ from: 360, to: 465 }, { from: 960, to: 1065 }])
  assert.deepEqual([runsOf([], 120), runsOf(trips(['8:00', '8:00']), 120)], [[], [{ from: 480, to: 495 }]])
})
test('trips after midnight stay on the day that they started on', () => {
  assert.deepEqual(runsOf(trips(['23:30', '24:20'], ['25:00', '25:40']), 120), [{ from: 1410, to: 1545 }])
  // Some timetables start them at zero again.
  assert.deepEqual(runsOf(trips(['0:10', '1:00']), 120), [{ from: 1440 + 0, to: 1500 }])
  // The day ends at 3 a.m., and a trip that is under way then counts from then.
  assert.deepEqual(runsOf(trips(['26:30', '27:30']), 120), [{ from: 1590, to: 1620 }])
  assert.deepEqual(runsOf(trips(['2:50', '4:00']), 120), [{ from: 180, to: 240 }])
  assert.deepEqual(runsOf(trips(['27:10', '27:40']), 120), [{ from: 180, to: 225 }])
})

const PEAKS = [{ from: 360, to: 540 }, { from: 900, to: 1080 }]
test('a corridor is in service in hours that it runs in, and always without a schedule', () => {
  const runs = { weekday: [{ from: 540, to: 900 }], saturday: [{ from: 480, to: 600 }], sunday: [] }
  assert.deepEqual([runsIn({ runs }, 'weekday', PEAKS), runsIn({ runs }, 'saturday', PEAKS), runsIn({ runs }, 'sunday', PEAKS)], [false, true, false])
  assert.deepEqual([runsIn({ runs: null }, 'sunday', PEAKS), runsIn({ runs: null }, 'sunday', []), runsEver({ runs }), runsEver({ runs: { ...runs, weekday: [], saturday: [] } })], [true, true, true, false])
  assert.deepEqual(allRuns([[{ from: 600, to: 700 }], [{ from: 300, to: 400 }, { from: 690, to: 800 }]]), [{ from: 300, to: 400 }, { from: 600, to: 800 }])
})
test('a transit route is peak only when weekday trips keep to the peaks, within an hour', () => {
  const only = (...weekday: [number, number][]) => isPeakOnly({ weekday: weekday.map(([from, to]) => ({ from, to })), saturday: [], sunday: [] }, PEAKS)
  assert.deepEqual([only([360, 540], [900, 1080]), only([330, 600]), only([885, 1140]), only([360, 1080]), only([360, 540], [720, 780], [900, 1080]), only([285, 540]), only()], [true, true, true, false, false, false, false])
  // With one part of the day for both peaks, nothing says so. Nor does a drawing without a schedule.
  assert.deepEqual([isPeakOnly({ weekday: [{ from: 420, to: 480 }], saturday: [], sunday: [] }, [{ from: 360, to: 1080 }]), isPeakOnly(null, PEAKS)], [false, false])
})

test('what an area loses without each is the same as from the start, with gaps filled again', async () => {
  // A grid with gaps, a line off to the side, and one that lies in another.
  const areas = [across(-1), across(1), along(-1), along(1), across(3), across(9), [at(-2, 9), at(2, 9)]].map((path) => bus(path))
  for (const gap of [0, 0.3, 3]) {
    const { all, only } = await overlay(areas)
    close(areaSqMi(all), areaSqMi(joinAreas(areas.flat())), 1e-6)
    for (const [i, own] of only.entries()) {
      const others = joinAreas(areas.filter((_, at) => at !== i).flat())
      const [was, is] = [fillGaps(all, gap), fillGaps(others, gap)]
      const { lost, gaps } = lostWithout(all, was.gaps, own, gap)
      assert.ok(Math.abs(areaSqMi(lost) - (areaSqMi(was.parts) - areaSqMi(is.parts))) < 1e-3, `${i} ${gap}`)
      assert.ok(Math.abs(areaSqMi(gaps) - areaSqMi(is.gaps)) < 0.02, `${i} ${gap}`)
    }
    assert.deepEqual(only[6], [])
  }
  assert.deepEqual(await overlay([]), { all: [], only: [] })
  close(areaSqMi((await overlay([areas[0]!])).only[0]!), areaSqMi(areas[0]!), 1e-6)
})
