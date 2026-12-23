import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { dayType } from '../src/engines/gtfs/calendar.ts'
import { byUse } from '../src/engines/gtfs/drawing.ts'
import { drawnTrips, startsOf, timesAlong, type DrawnPattern } from '../src/engines/gtfs/drawn.ts'
import { feedFromTexts } from '../src/engines/gtfs/feed.ts'
import { naturalCompare, routeLabels } from '../src/engines/gtfs/names.ts'
import { buildNetwork, stopFigures, type Network } from '../src/engines/gtfs/network.ts'
import { stopServiceTable } from '../src/engines/gtfs/stops.ts'
import { waitsAt } from '../src/engines/gtfs/waits.ts'
import { gtfsFiles, type FeedOut } from '../src/engines/gtfs/write.ts'
import { lengthMi, type LngLat } from '../src/engines/paths.ts'
import { prepare, profile, route, type Access, type RoutedNetwork, type Transfers } from '../src/engines/raptor.ts'
import type { Band, DayType } from '../src/engines/schedule.ts'
import { checkGolden } from './golden.ts'

// ---- The router ----

const plainTimes = (times: Float64Array) => Array.from(times, (time) => (Number.isFinite(time) ? time : null))
await checkGolden('raptor', {
  'Raptor.evaluate': async (network: RoutedNetwork, fn: string, args: never[]) => {
    const prepared = prepare(network)
    if (fn === 'route') {
      const { arrival, rounds } = route(prepared, ...(args as unknown as [Access[], Transfers, number, object]))
      return { arrival: plainTimes(arrival), rounds: [...rounds] }
    }
    const [access, transfers, from, to, step, options] = args as unknown as [Access[], Transfers, number, number, number | undefined, object]
    const { departures, best, typical, worst } = await profile(prepared, access, transfers, from, to, step, options)
    return { departures, best: plainTimes(best), typical: plainTimes(typical), worst: plainTimes(worst) }
  },
})

// ---- The trips of a day. The current app keeps a drawn schedule as clock times, and one pattern can run both ways. ----

interface OldBand { from: string; to: string; frequency: string | number }
interface OldPattern { id: string; directionId: string; both: boolean; runtimeMin: number; lengthMi: number; stops: { id: string; distMi: number }[]; shape?: LngLat[]; bands: Record<DayType, OldBand[]> }
interface OldProposal { key: string; name?: string; stops?: { id: string; name: string; lat: number; lon: number }[]; patterns: OldPattern[] }
const minutes = (clock: string) => clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
const bandsFrom = (bands: OldBand[]): Band[] => bands.filter(({ frequency }) => Number(frequency) > 0).map(({ from, to, frequency }) => {
  const [start, end] = [minutes(from), minutes(to)]
  return { from: start, to: end <= start ? end + 1440 : end, everyMin: Math.max(1, Number(frequency)) }
})
const patternsFrom = ({ patterns }: OldProposal): DrawnPattern[] => patterns.flatMap(({ id, directionId, both, runtimeMin, lengthMi: miles, stops, bands }) => {
  const one = {
    id, directionId: directionId || '0', runMinutes: runtimeMin, miles, stops: stops.map((stop) => ({ id: stop.id, mi: stop.distMi })),
    bands: { weekday: bandsFrom(bands.weekday), saturday: bandsFrom(bands.saturday), sunday: bandsFrom(bands.sunday) },
  }
  return both ? [one, { ...one, directionId: one.directionId === '1' ? '0' : '1', stops: one.stops.map((stop) => ({ ...stop, mi: miles - stop.mi })) }] : [one]
})
const none = feedFromTexts({})
const build = (feed: ReturnType<typeof feedFromTexts> | null, { date, routeIds, proposals = [] }: { date: string; routeIds: string[] | null; proposals?: OldProposal[] }): Network =>
  buildNetwork({
    feeds: feed ? [{ key: 'g', feed, date, routeIds }] : [], day: dayType(none, date).dayType,
    drawn: proposals.map((one) => ({ id: one.key, patterns: patternsFrom(one), stops: (one.stops ?? []).map(({ id, name, lat, lon }) => ({ id, name, at: [lon, lat] as LngLat })) })),
  })
/** What both versions know about a network. Transit routes are listed apart from it in version 3. */
const oldNetwork = ({ stops, trips }: Network) => ({
  stops: stops.map(({ id, name, at }) => ({ id, name, at })), trips: trips.map(({ id, route: key, directionId, stops: own, arr, dep }) => ({ id, key, directionId, stops: own, arr: [...Array.from(arr)], dep: [...Array.from(dep)] })),
})
const OTHER_SHAPE = 'its shape differs; the same trips and stops are compared below'
await checkGolden('analysis-network', {
  'AnalysisNetwork.bandTrips': (bands: OldBand[], runtime: number) => startsOf(bandsFrom(bands)).map((start) => ({ startMin: start, endMin: start + runtime })),
  'AnalysisNetwork.stopTimesAlong': timesAlong,
  'AnalysisNetwork.proposalTrips': (proposal: OldProposal, day: DayType) => drawnTrips(proposal.key, patternsFrom(proposal), day),
  'AnalysisNetwork.stopService': () => stopFigures({ stops: [], trips: [], dropped: 0 }),
}, {
  skip: {
    'AnalysisNetwork.modeOf': 'version 3 has eight modes; modeOfType is tested with the project', 'AnalysisNetwork.build': OTHER_SHAPE, 'AnalysisNetwork.evaluate': OTHER_SHAPE,
  },
})

const root = new URL('../../test/', import.meta.url)
interface Case { id: string; call: string; args: [Record<string, string>, string, [{ date: string; routeIds: string[] | null; proposals?: OldProposal[] }]] | [{ feed: null; date: string; routeIds: null; proposals: OldProposal[] } | null] }
const { cases } = (await import(new URL('cases/analysis-network.mjs', root).href)).default as { cases: Case[] }
interface OldNetwork { stops: { id: string; name: string; lat: number; lon: number }[]; trips: { id: string; routeKey: string; directionId: string; stops: number[]; arr: number[]; dep: number[] }[]; counts: { droppedRows: number } }
const golden = JSON.parse(readFileSync(new URL('golden/analysis-network.json', root), 'utf8')) as Record<string, OldNetwork & { stopId: string; trips: number; routes: number }[]>
for (const { id, call, args } of cases) {
  const [first, fn, more] = args
  const isBuild = call === 'AnalysisNetwork.build' || fn === 'build'
  if (!isBuild && call !== 'AnalysisNetwork.evaluate') continue
  test(`analysis-network: ${id}`, () => {
    const feed = fn ? feedFromTexts(first as Record<string, string>) : null
    const input = (fn ? more![0] : first) as { date: string; routeIds: string[] | null; proposals?: OldProposal[] } | null
    const network = input ? build(feed, input) : buildNetwork({ feeds: [], drawn: [], day: 'weekday' })
    if (isBuild) {
      const { stops, trips, counts } = golden[id]!
      assert.deepEqual(oldNetwork(network), {
        stops: stops.map((stop) => ({ id: stop.id, name: stop.name, at: [stop.lon, stop.lat] })),
        trips: trips.map(({ routeKey, directionId, id: trip, stops: own, arr, dep }) => ({ id: trip, key: routeKey, directionId, stops: own, arr, dep })),
      })
      assert.equal(network.dropped, counts.droppedRows)
    } else if (fn === 'stopService') {
      assert.deepEqual(stopFigures(network).map(({ stop, routes, ...figures }) => ({ stopId: network.stops[stop]!.id, ...figures, routes: routes.length })), golden[id]!.map((row) => ({ ...row })))
    } else {
      // The network of a whole feed says the same about each stop as the feed's own table.
      const table = new Map(stopServiceTable(feed!, input!.date).map((row) => [`g:${row.stopId}`, row]))
      for (const { stop, trips, peakHeadwaySec } of stopFigures(network)) {
        const row = table.get(network.stops[stop]!.id)!
        assert.deepEqual([trips, peakHeadwaySec], [row.trips, row.peakHeadwaySec])
        table.delete(network.stops[stop]!.id)
      }
      assert.equal(table.size, 0)
    }
  })
}

// ---- Names and drawings ----

const cases2 = (await import(new URL('cases/gtfs-browse.mjs', root).href)).default as { cases: { id: string; call: string }[] }
const calls = new Set(cases2.cases.map(({ call }) => call))
const OWN: Record<string, string> = {
  'App.gtfsBrowse.filterRoutes': 'the list of transit routes has its own search', 'App.gtfsBrowse.buildVisibilityFilter': 'version 3 redraws the layer without them',
  'App.gtfsBrowse.shapeDirections': 'directions come from trips that make the same stops', 'App.gtfsBrowse.uniqueServiceId': 'ids are random',
  ...Object.fromEntries([...calls].filter((call) => call.startsWith('App.gtfsStopList.')).map((call) => [call, 'stops are chosen on the map or in the table'])),
}
interface OldShape { properties: { shape_id: string }; geometry: { coordinates: LngLat[] } }
type OldRow = Record<string, string>
await checkGolden('gtfs-browse', {
  'App.gtfsBrowse.naturalCompare': (a: string | null, b: string | null) => naturalCompare(a ?? '', b ?? ''),
  'App.gtfsBrowse.representativeShape': ({ shapes }: { shapes: { shape_id: string; tripCount: number; lengthMi: number }[] }) =>
    [...shapes].sort((a, b) => byUse({ id: a.shape_id, trips: a.tripCount, miles: a.lengthMi }, { id: b.shape_id, trips: b.tripCount, miles: b.lengthMi }))[0] ?? null,
  // Put back together the way the current app lists them.
  'App.gtfsBrowse.buildRouteIndex': (shapes: { features: OldShape[] } | null, trips: OldRow[] | null, routes: OldRow[] | null) => {
    const feed = feedFromTexts({})
    for (const row of routes ?? []) feed.routes.set(row.route_id!, row)
    const listed = [...routeLabels(feed).map((label) => ({ ...label, key: label.id })), { id: '', key: '__unassigned__', number: '', name: 'Unassigned shapes', type: '', color: null }]
    const known = new Set((routes ?? []).map((row) => row.route_id))
    const usedBy = (shapeId: string) => (trips ?? []).filter((trip) => trip.shape_id === shapeId && known.has(trip.route_id!))
    return listed.flatMap(({ id, key, number, name, type, color }) => {
      const own = (shapes?.features ?? []).flatMap(({ properties: { shape_id }, geometry: { coordinates } }) => {
        const uses = usedBy(shape_id).filter((trip) => trip.route_id === id)
        if (id ? !uses.length : usedBy(shape_id).length) return []
        const signs = [...new Set(uses.map((trip) => trip.trip_headsign!).filter(Boolean))].sort(naturalCompare)
        return [{ shape_id, lengthMi: lengthMi(coordinates), tripCount: uses.length, headsigns: signs }]
      }).sort((a, b) => byUse({ id: a.shape_id, trips: a.tripCount, miles: a.lengthMi }, { id: b.shape_id, trips: b.tripCount, miles: b.lengthMi }))
      return own.length ? [{ routeKey: key, route_id: id, short: number, long: name, type, color: color ?? '', agency_id: feed.routes.get(id)?.agency_id ?? '', shapes: own, tripCount: own.reduce((sum, { tripCount }) => sum + tripCount, 0) }] : []
    })
  },
}, { skip: OWN, tolerance: { relative: 1e-4, why: 'lengths are measured on the same sphere by a flat-earth formula' } })

// ---- Waits, by hand ----

test('a wait runs from an arrival to the next departure that can still be made', () => {
  const at: LngLat = [-105, 39.7]
  const trip = (id: string, key: string, directionId: string, stops: number[], start: number) => ({ id, route: key, directionId, stops, arr: stops.map((_, i) => (start + 10 * i) * 60), dep: stops.map((_, i) => (start + 10 * i) * 60) })
  // Stops 0-1-2, with a second pole (3) across the street from 1.
  const network: Network = {
    stops: [{ id: 'a', name: 'A', at: [-105.1, 39.7] }, { id: 'b', name: 'B', at }, { id: 'c', name: 'C', at: [-104.9, 39.7] }, { id: 'd', name: 'D', at: [-105, 39.7001] }], dropped: 0,
    trips: [trip('1', 'x', '0', [0, 1, 2], 480), trip('2', 'x', '0', [0, 1, 2], 510), trip('3', 'y', '0', [3, 2], 491), trip('4', 'y', '0', [3, 2], 505), trip('5', 'y', '0', [3, 2], 540)],
  }
  // X reaches B at 490 and 520. The 491 leaves too soon for the first, which waits 15 minutes; the second waits 20.
  const [wait, ...others] = waitsAt(network, [1, 3])
  assert.deepEqual(others, [], 'nobody arrives there on Y, which starts there')
  assert.deepEqual(wait, { from: { route: 'x', directionId: '0' }, to: { route: 'y', directionId: '0' }, changes: 2, usual: 17.5 * 60, shortest: 15 * 60, longest: 20 * 60 })
  assert.deepEqual(waitsAt(network, [1]), [], 'and nowhere to change at one stop alone')
  assert.equal(waitsAt(network, [1, 3], { mostSec: 16 * 60 })[0]!.changes, 1)
})

// ---- Writing a feed ----

interface OldExport {
  agency: { name: string; url: string; timezone: string }; startDate: string; endDate: string
  routes: { routeId: string; shortName: string; longName: string; routeType: number; color: string; proposal: OldProposal }[]
}
const outFrom = ({ agency, startDate, endDate, routes }: OldExport): FeedOut => ({
  agency, start: startDate, end: endDate,
  stops: [...new Map(routes.flatMap(({ proposal }) => proposal.stops!).map((stop) => [stop.id, { id: stop.id, name: stop.name, code: '', at: [stop.lon, stop.lat] as LngLat }])).values()],
  routes: routes.map(({ shortName, longName, routeType, color, proposal }) => ({
    number: shortName, name: longName, type: routeType, color,
    patterns: proposal.patterns.flatMap((pattern) => patternsFrom({ key: '', patterns: [pattern] }).map((one, i) => ({ ...one, path: i ? [...(pattern.shape ?? [])].reverse() : pattern.shape ?? [] }))),
  })),
})
/** Every trip of a week in a feed, whatever its ids: how it runs and where it stops when. */
function tripsOfWeek(texts: Record<string, string>) {
  const feed = feedFromTexts(texts)
  return ['20270108', '20270109', '20270110'].map((date) => {
    const { stops, trips } = buildNetwork({ feeds: [{ key: 'f', feed, date }], drawn: [], day: 'weekday' })
    return trips.map(({ route: key, directionId, stops: own, arr, dep }) =>
      [feed.routes.get(key.slice(2))!.route_short_name, directionId, own.map((stop, i) => `${stops[stop]!.at} ${arr[i]} ${dep[i]}`).join(' ')].join(' ')).sort()
  })
}
const exports = (await import(new URL('cases/gtfs-export.mjs', root).href)).default as { cases: { id: string; args: [OldExport] }[] }
const written = JSON.parse(readFileSync(new URL('golden/gtfs-export.json', root), 'utf8')) as Record<string, { error?: string; files: { name: string; text: string }[] }>
for (const { id, args } of exports.cases) {
  const { error, files } = written[id]!
  // The form itself checks the agency and dates.
  if (error && id !== 'all-empty') continue
  test(`gtfs-export: ${id} has the same trips`, () => {
    const now = gtfsFiles(outFrom(args[0]))
    if (error) return assert.equal(now, null)
    const old = Object.fromEntries(files.map(({ name, text }) => [name, text]))
    assert.deepEqual(tripsOfWeek(now!), tripsOfWeek(old))
    assert.ok(tripsOfWeek(now!).flat().length, 'there are trips to compare')
    assert.equal('frequencies.txt' in now!, false)
    const column = (texts: Record<string, string>, file: string, name: string) => feedFromTexts(texts).tables[file]!.rows.map((row) => row[name])
    for (const [file, name] of [['routes.txt', 'route_color'], ['routes.txt', 'route_text_color'], ['routes.txt', 'route_long_name'], ['routes.txt', 'route_type'], ['stops.txt', 'stop_lat'], ['calendar.txt', 'service_id'], ['calendar.txt', 'end_date'], ['agency.txt', 'agency_timezone']] as const) {
      assert.deepEqual(column(now!, file, name), column(old, file, name), `${file} ${name}`)
    }
  })
}

test('the recorded feed files are still there', () => assert.ok(readdirSync(new URL('fixtures/gtfs/mini/', root)).includes('stop_times.txt')))
