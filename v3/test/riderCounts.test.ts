import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countsIn, countTable, matchCounts, reviewCounts, type Countable } from '../src/engines/riderCounts.ts'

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

const review = (csv: string, answers: Record<string, string> = {}, agencies: string[] = []) => {
  const source = countTable(table(csv))
  assert.ok(source && !('problem' in source))
  return reviewCounts(source, agencies, new Map(Object.entries(answers)), [], [[...oneRoute, ...stops]])
}

test('only a unique agency name match resolves an agency choice', () => {
  const csv = 'Route,Agency Name,Riders\n15,Agency A,300\nB15,Agency B,900\nTotal,,1200'
  for (const agencies of [[], ['Agency'], ['Agency A', 'Agency B']]) {
    const pending = review(csv, {}, agencies)
    assert.deepEqual(pending.questions.map(({ label, options }) => [label, options]), [['Agency Name', ['Agency A', 'Agency B']]])
    assert.deepEqual(pending.rows, [])
  }
  const automatic = review(csv, {}, [' agency  a ', 'Agency A'])
  assert.deepEqual(automatic.questions, [])
  assert.equal(automatic.rows[0]!.riders.weekday, 300)
  const disjoint = review('Agency,Route,Riders\nAgency A,15,300\nAgency B,20,900', {}, ['Agency A'])
  assert.deepEqual(disjoint.rows.map(({ riders }) => riders.weekday), [300])
  const codes = review('Route,Agency ID,Agency Name,Riders\n15,A,Agency A,300\n15,B,Agency B,900', {}, ['Agency B'])
  assert.deepEqual(codes.questions, [])
  assert.deepEqual(codes.rows.map(({ riders }) => riders.weekday), [900])
  assert.equal(review(csv, { 'Agency Name': 'Agency B' }).rows[0]!.riders.weekday, 900)
})

test('a name that matches no feed is not left out unasked when the project has several agencies', () => {
  const csv = 'Agency,Route,Riders\nUTA,15,300\nPark City Transit,20,900'
  const agencies = ['Utah Transit Authority', 'Park City Transit']
  const pending = review(csv, {}, agencies)
  assert.deepEqual(pending.questions, [{ label: 'Agency', options: ['UTA', 'Park City Transit'], value: undefined }])
  assert.deepEqual(pending.rows, [])
  const other = review(csv, { Agency: 'UTA' }, agencies)
  assert.deepEqual([other.rows.map(({ riders }) => riders.weekday), other.agency, other.otherAgencies], [[300], undefined, ['Park City Transit']])
  const known = review(csv, { Agency: 'Park City Transit' }, agencies)
  assert.deepEqual([known.rows.map(({ riders }) => riders.weekday), known.agency], [[900], 'Park City Transit'])
})

test('only choices still relevant to the selected rows remain', () => {
  const csv = 'Route,Agency,Month,Fiscal Year,Weekday\n15,A,Jan,2025,300\n15,A,Feb,2025,320\n15,A,Jan,2026,340\n15,B,Mar,2027,900'
  assert.deepEqual(review(csv, {}, ['A']).questions.map(({ label, options }) => [label, options]), [['Month', ['Jan', 'Feb']], ['Fiscal Year', ['2025', '2026']]])
  const one = review(csv, { Month: 'Feb' }, ['A'])
  assert.equal(one.questions.length, 1)
  assert.deepEqual(one.rows.map(({ riders }) => riders.weekday), [320])
  assert.deepEqual(review(csv, { Month: 'Jan', 'Fiscal Year': '2026' }, ['A']).rows.map(({ riders }) => riders.weekday), [340])
  assert.deepEqual(review(csv, { Month: 'Mar' }, ['A']).rows, [])
})

test('day, direction, stop and route distinguish counts without a choice', () => {
  const csv = 'Route,Stop,Direction,Day Type,Season,Riders\n15,a,N,Weekday,Spring,12\n15,a,S,Weekday,Fall,13\n15,b,N,Weekday,Fall,14\n20,a,N,Weekday,Fall,15\n15,a,N,Sunday,Fall,16'
  assert.equal(review(csv).rows.length, 5)
  const repeated = csv + '\n15,a,N,Weekday,Fall,17'
  assert.deepEqual(review(repeated).questions.map(({ label }) => label), ['Season'])
  const { riders } = matchCounts(review(repeated, { Season: 'Fall' }).rows, [], [[...oneRoute, ...stops]])
  assert.deepEqual(riders.get('r15'), { weekday: 44, sunday: 16 })
})

test('a single distinguishing label is usable, measures and ambiguous labels are not', () => {
  const csv = 'Route,Survey Wave,Weekday\n15,Before,200\n15,After,210'
  assert.equal(review(csv).questions[0]?.label, 'Survey Wave')
  assert.equal(review(csv, { 'Survey Wave': 'After' }).rows[0]?.riders.weekday, 210)
  for (const csv of [
    'Route,Weekday\n15,200\n15,210',
    'Route,Weekday,Alightings\n15,200,11\n15,210,12',
    'Route,Wave,Source,Weekday\n15,X,First,200\n15,Y,Second,210',
  ]) assert.deepEqual(review(csv).problem, { problem: 'duplicateCounts', rows: ['15'] })
})

test('repeat checks follow the selection, including zeros and a blank label', () => {
  const csv = 'Route,Season,Weekday\n15,Spring,300\n15,Fall,320\n15,Fall,320\n20,Fall,10'
  assert.equal(review(csv, { Season: 'Spring' }).rows[0]?.riders.weekday, 300)
  assert.deepEqual(review(csv, { Season: 'Fall' }).problem, { problem: 'duplicateCounts', rows: ['15'] })
  assert.deepEqual(review(csv, { Season: 'Fall' }).rows, [])
  assert.equal(review('Stop,Weekday,Saturday\nb,0,\nb,0,12').rows.length, 2)
  assert.equal(review('Stop,Season,Riders\nb,,1\nb,Fall,2', { Season: '' }).rows[0]?.riders.weekday, 1)
})

test('period totals cannot become choices, even alongside several years', () => {
  for (const heading of ['Monthly Riders', 'Annual Boardings']) {
    assert.deepEqual(countTable(table('Route,Year,' + heading + '\n15,2025,200\n15,2026,300')), { problem: 'countPeriod' })
  }
  assert.deepEqual(countTable(table('Route,Month,Units,Boardings\n15,May,Monthly,100\n15,Jun,Monthly,150')), { problem: 'countPeriod' })
  assert.equal(review('Route,FY,Average Riders\n15,2025,200\n15,2026,300', { FY: '2025' }).rows[0]?.riders.weekday, 200)
})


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
