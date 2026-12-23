import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countsIn, matchCounts, type Countable } from '../src/engines/riderCounts.ts'

const table = (text: string) => { const [columns, ...rows] = text.split('\n').map((line) => line.split(',')); return { columns: columns!, rows } }
const counts = (text: string) => countsIn(table(text))?.map(({ route, stop, riders }) => [route.join('/'), stop.join('/'), riders])

test('counts by type of day come from columns or from rows', () => {
  assert.deepEqual(counts('Route,Route Name,Avg Weekday Boardings,Sat,Sunday\n15,Colfax,20000,12000,9000.5'), [['15/Colfax', '', { weekday: 20000, saturday: 12000, sunday: 9000.5 }]])
  assert.deepEqual(counts('stop_id,stop_name,service day,ons,offs\n7,Main,Weekday,50,40\n7,Main,Saturday,20,10'), [['', '7/Main', { weekday: 50 }], ['', '7/Main', { saturday: 20 }]])
  assert.deepEqual(counts('Line,Ridership\n15,500'), [['15', '', { weekday: 500 }]])
  assert.deepEqual(counts('Route,Average Weekday,Sat Avg\n15,20,10'), [['15', '', { weekday: 20, saturday: 10 }]])
  assert.deepEqual(counts('RouteName,WeekdayRiders\nColfax,1'), [['Colfax', '', { weekday: 1 }]])
})
test('boardings are taken before anything else about the same days', () => {
  assert.deepEqual(counts('Route,Weekday Trips,Weekday Boardings,Riders per Hour\n15,200,20000,30'), [['15', '', { weekday: 20000 }]])
})
test('without names, counts, or one time for all, it is some other table', () => {
  for (const text of ['Name,Weekday\nA,1', 'Route,Weekday Headway,Saturday Headway\n15,15,30', 'Route,Weekday start,Weekday end\n15,5,23', 'Route,Length\n15,9', 'Route,Year,Riders\n15,2024,1\n15,2025,2', 'Route,Riders\n15,many']) assert.equal(countsIn(table(text)), null, text)
  assert.equal(countsIn(table('Route,Year,Riders\n15,2025,1\n16,2025,2'))!.length, 2)
})

const route = (key: string, ...names: string[]): Countable => ({ key, kind: 'route', names })
const rows = (text: string) => countsIn(table(text))!
test('names match by number, then id, then name; one that several have matches none', () => {
  const feed = [route('f/1', '15', '15A', 'Colfax'), route('f/2', '15L', '15', 'Colfax Limited'), route('f/3', '40', 'x', 'Colfax')]
  const { riders, missed } = matchCounts(rows('Route,Weekday\nRoute 015,10\n15a,5\ncolfax  limited,7\nColfax,1\nTotal,23'), [], [feed])
  assert.deepEqual([...riders], [['f/1', { weekday: 15 }], ['f/2', { weekday: 7 }]])
  assert.deepEqual(missed, ['Colfax', 'Total'])
})
test('a copy gets the count too, and of two feeds the one with more of the names', () => {
  const [one, other] = [[route('f/1', '15')], [route('g/1', '15'), route('g/2', '20')]]
  assert.deepEqual([...matchCounts(rows('Route,Weekday\n15,10\n20,4'), [route('mine', '15')], [one, other]).riders.keys()], ['mine', 'g/1', 'g/2'])
})
