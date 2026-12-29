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
  assert.deepEqual(missed, ['Colfax'])
})
test('a copy gets the count too, and of two feeds the one with more of the names', () => {
  const [one, other] = [[route('f/1', '15')], [route('g/1', '15'), route('g/2', '20')]]
  assert.deepEqual([...matchCounts(rows('Route,Weekday\n15,10\n20,4'), [route('mine', '15')], [one, other]).riders.keys()], ['mine', 'g/1', 'g/2'])
})

const oneRoute = [route('r15', '15', 'B15'), route('r20', '20')]
const stops: Countable[] = ['a', 'b'].map((key) => ({ kind: 'stop', key, names: [key] }))
const matched = (csv: string) => matchCounts(rows(csv), [], [[...oneRoute, ...stops]])

test('route footers do not affect the period, duplicate checks, matching or stop counts', () => {
  const csv = 'Route,Stop,Year,Weekday\n15,a,2025,5\nTotal,a,,5\nTotal,a,,5\n TOTAL ,b,,6\nTotal Express,b,2025,10'
  const { riders, missed } = matched(csv)
  assert.deepEqual(missed, ['Total Express'])
  assert.deepEqual(riders.get('a'), { weekday: 5 })
  assert.deepEqual(riders.get('b'), { weekday: 10 })
  assert.deepEqual(riders.get('r15'), { weekday: 5 })
  assert.equal(counts('Route,Weekday\nTotal,42'), undefined)
})

test('a total and its parts can be zero for the same day without hiding other days', () => {
  const csv = 'Route,Direction,Weekday,Saturday\n15,Both,0,\n15,Both,0,\n15,N,0,25\n15,S,0,30'
  assert.deepEqual(matched(csv).riders.get('r15'), { weekday: 0, saturday: 55 })
})

test('route totals win per day, even when zero, while stops keep their counts', () => {
  const csv = 'Route,Stop,Weekday,Saturday,Sunday\n15,a,5000,30,10\nB15,,9000,,0\nRoute 015,b,4000,20,5\n20,b,12,7,'
  const { riders, missed } = matched(csv)
  assert.deepEqual(missed, [])
  assert.deepEqual(riders.get('r15'), { weekday: 9000, saturday: 50, sunday: 0 })
  assert.deepEqual(riders.get('r20'), { weekday: 12, saturday: 7 })
  assert.deepEqual(riders.get('a'), { weekday: 5000, saturday: 30, sunday: 10 })
  assert.deepEqual(riders.get('b'), { weekday: 4012, saturday: 27, sunday: 5 })
})

test('a total by direction overrides only the days that it gives, in either order', () => {
  for (const label of ['Total', ' ALL ', 'both', 'Combined']) {
    const data = ['15,North,220,100', '15,South,180,50', '15,' + label + ',400,']
    for (const order of [data, data.toReversed()]) {
      const result = matched('Route,Direction,Weekday,Sat\n' + order.join('\n'))
      assert.deepEqual(result.riders.get('r15'), { weekday: 400, saturday: 150 }, label)
    }
  }
})

test('subtotals stay with the right stop, route, time and day', () => {
  const csv = 'Route,Stop,Day Type,Direction,Time of Day,Riders\n15,a,Weekday,North,AM,12\n15,a,Weekday,South,AM,14\nB15,a,Weekday,Both,AM,25\n15,a,Weekday,North,PM,2\n15,b,Weekday,North,AM,4\n20,a,Weekday,North,AM,6\n15,a,Sunday,North,AM,8'
  const { riders } = matched(csv)
  assert.deepEqual(riders.get('r15'), { weekday: 31, sunday: 8 })
  assert.deepEqual(riders.get('r20'), { weekday: 6 })
  assert.deepEqual(riders.get('a'), { weekday: 33, sunday: 8 })
  assert.deepEqual(riders.get('b'), { weekday: 4 })
})

test('parts add up without a total and broader totals replace nested ones', () => {
  for (const heading of ['Branch', 'Route Pattern', 'trip_id', 'Time of Day', 'Direction ID']) {
    const base = 'Route,' + heading + ',Weekday\n15,A,15.14\n15,B,15.14'
    assert.equal(matched(base).riders.get('r15')?.weekday, 30.3, heading)
    assert.equal(matched(base + '\n15,Combined,32').riders.get('r15')?.weekday, 32, heading)
  }
  const csv = 'Route,Direction,Branch,Weekday\n15,North,X,12\n15,North,Y,8\n15,North,All,20\n15,South,X,10\n15,Total,,31'
  assert.deepEqual(matched(csv).riders.get('r15'), { weekday: 31 })
})

test('a stop total is for the route, and stop-only files and missing stops still work', () => {
  const { riders, missed } = matched('Route,Stop,Weekday,Sat\n15,a,20,2\n15,unknown,10,1\n15,Total,35,')
  assert.deepEqual(missed, ['unknown'])
  assert.deepEqual(riders.get('r15'), { weekday: 35, saturday: 3 })
  assert.deepEqual(riders.get('a'), { weekday: 20, saturday: 2 })
  assert.deepEqual(matched('Stop,Direction,Riders\na,N,2\na,S,8\na,All,10\nb,N,3').riders.get('a'), { weekday: 10 })
})
