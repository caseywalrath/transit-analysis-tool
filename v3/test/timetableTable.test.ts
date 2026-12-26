// The timetable of one transit route, as the table shows it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { timetable } from './fixtures/timetable.ts'
import { feedFromTexts } from '../src/engines/gtfs/feed.ts'
import { mergedStops, timetableOf } from '../src/engines/gtfs/timetable.ts'
import { timetableColumns } from '../src/ui/table/timetableColumns.ts'
import { cellText, toCSV } from '../src/ui/table/tableModel.ts'

const WEDNESDAY = '20260304'
const csv = (header: string, rows: string[]) => [header, ...rows].join('\n')
/** A line of five stops with a short turn, a trip that skips a stop, one past midnight and one without a time at a stop. */
const texts = (points: boolean): Record<string, string> => ({
  'agency.txt': csv('agency_id,agency_name,agency_url,agency_timezone', ['A,City,https://example.org,America/Denver']),
  'stops.txt': csv('stop_id,stop_name,stop_lat,stop_lon', ['a,A St,39.70,-105', 'b,B St,39.71,-105', 'c,C St,39.72,-105', 'd,D St,39.73,-105', 'e,E St,39.74,-105']),
  'routes.txt': csv('route_id,route_short_name,route_long_name,route_type', ['R,1,Main,3']),
  'calendar.txt': csv('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', ['wk,1,1,1,1,1,0,0,20260101,20261231']),
  'trips.txt': csv('route_id,service_id,trip_id,direction_id,trip_headsign,block_id', ['R,wk,t1,0,Uptown,10', 'R,wk,t2,0,Uptown,11', 'R,wk,short,0,Midtown,12', 'R,wk,late,0,Uptown,10', 'R,wk,skip,0,Uptown,13']),
  'stop_times.txt': csv('trip_id,arrival_time,departure_time,stop_id,stop_sequence,timepoint', [
    ...[['t1', 6], ['t2', 7]].flatMap(([trip, hour]) => ['a', 'b', 'c', 'd', 'e'].map((stop, i) => `${trip},0${hour}:${i}0:00,0${hour}:${i}${i === 4 ? 0 : 1}:00,${stop},${i + 1},${points && (i === 0 || i === 2 || i === 4) ? 1 : 0}`)),
    // It starts at C, ten minutes before the second passes there.
    `short,07:10:00,07:10:00,c,1,${points ? 1 : 0}`, 'short,07:20:00,07:20:00,d,2,0',
    ...['24:50', '25:00', '', '25:20', '25:30'].map((time, i) => `late,${time && `${time}:00`},${time && `${time}:00`},${'abcde'[i]},${i + 1},${points && i % 2 === 0 ? 1 : 0}`),
    ...['a', 'b', 'd', 'e'].map((stop, i) => `skip,08:${i}0:00,08:${i}0:00,${stop},${i + 1},${points && (i === 0 || i === 3) ? 1 : 0}`),
  ]),
})

test('stops of different trips are merged into one order', () => {
  assert.equal(mergedStops([...'abcde'], [...'abxde']).join(''), 'abcxde')
  assert.equal(mergedStops([...'cde'], [...'abc']).join(''), 'abcde')
  // A loop passes its first stop twice.
  assert.equal(mergedStops([...'abca'], [...'aca']).join(''), 'abca')
})

test('each trip is a row, in the order in which trips pass, with the times of the feed', () => {
  const found = timetableOf(feedFromTexts(texts(true)), WEDNESDAY, 'R')
  const [way] = found.ways
  assert.deepEqual([found.ways.length, way!.headsign, found.hasTimepoints], [1, 'Uptown', true])
  assert.deepEqual(way!.stops.map(({ name }) => name), ['A St', 'B St', 'C St', 'D St', 'E St'])
  // The short turn comes before the second trip, which starts earlier but passes C later.
  assert.deepEqual(way!.trips.map(({ id }) => id), ['t1', 'short', 't2', 'skip', 'late'])
  assert.deepEqual(way!.patterns.map(({ stops, trips }) => [stops.length, trips]), [[5, 3], [4, 1], [2, 1]])
  assert.deepEqual(way!.trips.find(({ id }) => id === 'late')!.times, [1490, 1500, null, 1520, 1530])
  // The last stop has when it arrives, the others when it leaves.
  assert.deepEqual(way!.trips[0]!.times, [361, 371, 381, 391, 400])
})

test('timepoints go across the top, or every stop where the feed marks none', () => {
  const found = timetableOf(feedFromTexts(texts(true)), WEDNESDAY, 'R')
  const labels = (all: ReturnType<typeof timetableColumns>) => all.columns.map(({ label }) => label)
  const points = timetableColumns(found, '0', null, 'timepoints')
  assert.deepEqual(labels(points), ['Block', 'Headsign', 'A St', 'C St', 'E St', 'Trip ID'])
  assert.deepEqual(labels(timetableColumns(found, '0', null, 'all')), ['Block', 'Headsign', 'A St', 'B St', 'C St', 'D St', 'E St', 'Trip ID'])
  // One pattern has its own stops only, with its first and last.
  const short = timetableColumns(found, '0', 2, 'timepoints')
  assert.deepEqual([labels(short), short.rows.length], [['Block', 'C St', 'D St', 'Trip ID'], 1])
  const unmarked = timetableOf(feedFromTexts(texts(false)), WEDNESDAY, 'R')
  assert.deepEqual([unmarked.hasTimepoints, labels(timetableColumns(unmarked, '0', null, 'timepoints')).length], [false, 8])
  // Times sort as numbers and are written as times.
  assert.equal(cellText(points.columns[2]!, 1490), '12:50 AM +1')
  assert.equal(toCSV(points.columns, points.rows.slice(-1)).split(/\r?\n/)[1], '10,Uptown,12:50 AM +1,,1:30 AM +1,late')
})

test('both directions of a feed without headsigns or timepoints', () => {
  const found = timetableOf(feedFromTexts(timetable()), WEDNESDAY, 'BR')
  assert.deepEqual(found.ways.map(({ headsign, trips, stops }) => [headsign, trips.length, stops.length]), [['', 34, 5], ['', 34, 5]])
  assert.deepEqual(timetableOf(feedFromTexts(timetable()), '20260308', 'BR').ways, [])
})
