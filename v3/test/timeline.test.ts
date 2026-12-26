import assert from 'node:assert/strict'
import { test } from 'node:test'
import { produce } from 'immer'
import { bandsOn, tripsOn, type Band } from '../src/engines/schedule.ts'
import { averaged, spread, stacked, wholeMinutes } from '../src/engines/timeline.ts'
import { copyDay, hoursOf, runTimeOf, setRunTime, setTimeline, timelineOf } from '../src/project/timeline.ts'
import * as transit from '../src/project/transit.ts'
import type { Project } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const band = (from: number, to: number, everyMin: number): Band => ({ from: from * 60, to: to * 60, everyMin })
const shown = (...ways: Band[][]) => wholeMinutes(averaged(ways))

test('two directions that run alike are one timeline', () => {
  const day = [band(6, 9, 15), band(9, 18, 30)]
  assert.deepEqual(averaged([day, structuredClone(day)]), day)
  assert.deepEqual(averaged([day]), day)
  assert.deepEqual(averaged([[], day]), day)
  assert.deepEqual(averaged([]), [])
})
test('trips per hour are averaged, and shown to the minute', () => {
  // 4 and 2 an hour are 3 an hour.
  assert.deepEqual(shown([band(6, 22, 15)], [band(6, 22, 30)]), [band(6, 22, 20)])
  assert.deepEqual(shown([band(6, 9, 15.1), band(9, 22, 30.2)], [band(6, 9, 15.2), band(9, 22, 29.9)]), [band(6, 9, 15), band(9, 22, 30)])
  // Periods that read the same are one.
  assert.deepEqual(shown([band(6, 9, 15.1), band(9, 22, 15.2)]), [band(6, 22, 15)])
})
test('changes that are close together happen halfway, and no trip is cut off at the ends', () => {
  const day = shown([band(5, 9, 15), band(9, 20, 30)], [{ from: 320, to: 560, everyMin: 15 }, { from: 560, to: 1215, everyMin: 30 }])
  assert.deepEqual(day, [{ from: 300, to: 550, everyMin: 15 }, { from: 550, to: 1215, everyMin: 30 }])
})
test('a commuter route keeps both of its peaks', () => {
  assert.deepEqual(shown([band(6, 9, 20)], [band(15, 18, 30)]), [band(6, 9, 20), band(15, 18, 30)])
  // One stray trip the other way does not make the peak look half as frequent.
  assert.deepEqual(shown([band(6, 9, 20)], [{ from: 430, to: 435, everyMin: 5 }, band(15, 18, 30)]), [band(6, 9, 20), band(15, 18, 30)])
})
test('single trips stay single trips', () => {
  const [out, back] = [[{ from: 420, to: 425, everyMin: 5 }], [{ from: 435, to: 440, everyMin: 5 }]]
  assert.deepEqual(shown(out, back), [...out, ...back])
})
test('patterns with the same periods add up exactly', () => {
  assert.deepEqual(stacked([[band(6, 9, 30)], [band(6, 9, 30), band(9, 12, 60)]]), [band(6, 9, 15), band(9, 12, 60)])
  assert.equal(stacked([[band(6, 22, 15)], [band(7, 9, 15)]]), null)
})

test('an edit gives each pattern its part, and reads as it was typed', () => {
  // Out: a long and a short pattern. Back: one.
  const ways = [[[band(6, 9, 30), band(9, 18, 60)], [band(6, 9, 30)]], [[band(6, 9, 20), band(9, 18, 60)]]]
  const read = (all: Band[][][]) => averaged(all.map((patterns) => stacked(patterns)!))
  const before = read(ways)
  assert.deepEqual(wholeMinutes(before), [band(6, 9, 17), band(9, 18, 60)])
  const after = spread(ways, before, [{ ...before[0]!, everyMin: 10 }, before[1]!])
  assert.deepEqual(wholeMinutes(read(after)), [band(6, 9, 10), band(9, 18, 60)])
  // Both patterns out still run as often as each other, and the short one still not at midday.
  assert.equal(after[0]![0]![0]!.everyMin, after[0]![1]![0]!.everyMin)
  assert.equal(after[0]![1]!.length, 1)
  // An edge moves for all of them.
  const later = spread(ways, before, [{ ...before[0]!, to: 600 }, { ...before[1]!, from: 600 }])
  assert.deepEqual(later.flat().map((bands) => bands[0]!.to), [600, 600, 600])
  assert.deepEqual(spread(ways, before, []), [[[], []], [[]]])
})
test('an edit of one peak of a commuter route leaves the other way alone', () => {
  const ways = [[[band(6, 9, 20)]], [[band(15, 18, 30)]]]
  const [am, pm] = averaged(ways.map(([one]) => one!)) as [Band, Band]
  assert.deepEqual(spread(ways, [am, pm], [{ ...am, everyMin: 10 }, pm]), [[[band(6, 9, 10)]], [[band(15, 18, 30)]]])
  // A new period between them runs both ways.
  assert.deepEqual(spread(ways, [am, pm], [am, band(10, 14, 60), pm]), [[[band(6, 9, 20), band(10, 14, 60)]], [[band(10, 14, 60), band(15, 18, 30)]]])
})

const after = (change: (draft: Project) => void, project = sampleProject()) => produce(project, change)
const uneven = after((draft) => {
  const route = draft.transitRoutes.r15!
  route.schedule = { weekday: [band(6, 22, 15)], saturday: [band(8, 20, 30)], sunday: 'saturday' }
  route.directions[1]!.patterns[0]!.schedule = { weekday: [band(6, 22, 30)], saturday: [band(8, 20, 60)], sunday: 'none' }
})
const schedules = (project: Project) => { const route = project.transitRoutes.r15!; return transit.patternsOf(route).map((pattern) => transit.scheduleOf(route, pattern)) }

test('a transit route has one timeline, whatever its directions have', () => {
  const timeline = timelineOf(uneven, uneven.transitRoutes.r15!, null)
  assert.deepEqual([timeline.weekday, timeline.saturday, timeline.sunday].map((bands) => wholeMinutes(bands as Band[])), [[band(6, 22, 20)], [band(8, 20, 40)], [band(8, 20, 30)]])
  const same = sampleProject()
  assert.deepEqual(timelineOf(same, same.transitRoutes.r15!, null), same.transitRoutes.r15!.schedule)
})
test('where directions run alike, an edit is what each of them gets', () => {
  const next = [band(6, 9, 10)]
  const edited = after((draft) => setTimeline(draft, 'r15', null, { weekday: next }))
  assert.deepEqual(schedules(edited).map(({ weekday }) => weekday), [next, next])
  assert.equal(edited.transitRoutes.r15!.directions[1]!.patterns[0]!.schedule, undefined)
})
test('where they differ, each keeps its part and its other days', () => {
  const edited = after((draft) => setTimeline(draft, 'r15', null, { weekday: [band(6, 22, 10)] }), uneven)
  assert.deepEqual(schedules(edited).map(({ weekday }) => weekday[0]!.everyMin), [7.5, 15])
  assert.deepEqual(schedules(edited).map(({ saturday }) => saturday), schedules(uneven).map(({ saturday }) => saturday))
  const copied = after((draft) => copyDay(draft, 'r15', null, 'weekday', 'sunday'), uneven)
  assert.deepEqual(schedules(copied).map((schedule) => tripsOn(bandsOn(schedule, 'sunday'))), [64, 32])
  assert.deepEqual(schedules(after((draft) => setTimeline(draft, 'r15', null, { saturday: 'none' }), uneven)).map(({ saturday }) => saturday), ['none', 'none'])
})
test('one pattern has a timeline of its own', () => {
  const project = after((draft) => { transit.addPattern(draft, 'r15') })
  const route = project.transitRoutes.r15!
  const [every] = hoursOf(project, route, 'weekday')
  const [own] = hoursOf(project, route, 'weekday', 1)
  assert.equal(every!.everyMin, own!.everyMin / 2)
  const edited = after((draft) => setTimeline(draft, 'r15', 1, { weekday: [] }), project)
  assert.deepEqual(hoursOf(edited, edited.transitRoutes.r15!, 'weekday'), route.schedule.weekday)
})
test('one run time stands for both directions', () => {
  const project = after((draft) => { const [out, back] = transit.patternsOf(draft.transitRoutes.r15!); out!.runMinutes = 60; back!.runMinutes = 64 })
  assert.equal(runTimeOf(project, project.transitRoutes.r15!, transit.WHOLE), 62)
  assert.equal(runTimeOf(project, project.transitRoutes.r15!, { direction: 1, pattern: null }), 64)
  const faster = after((draft) => setRunTime(draft, 'r15', transit.WHOLE, 31), project)
  assert.deepEqual(transit.patternsOf(faster.transitRoutes.r15!).map(({ runMinutes }) => runMinutes), [30, 32])
  const reset = after((draft) => setRunTime(draft, 'r15', transit.WHOLE, null), project)
  assert.deepEqual(transit.patternsOf(reset.transitRoutes.r15!).map(({ runMinutes }) => runMinutes), [undefined, undefined])
})
