import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { downloadTimetable, lastDate, listedIn, listedNamed, listedNear, timetableEnd, timetablesNear } from '../src/data/catalog.ts'
import { readZipParts } from '../src/data/zipParts.ts'

const HEAD = 'id,data_type,provider,name,urls.latest,urls.license,location.bounding_box.minimum_latitude,location.bounding_box.maximum_latitude,location.bounding_box.minimum_longitude,location.bounding_box.maximum_longitude,status'
const csv = (...rows: string[]) => [HEAD, ...rows].join('\n')
const CITY = 'c,gtfs,City Transit,,https://x.test/c.zip,https://city.test/terms,39.5,39.9,-105.2,-104.7,active'
const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })

test('only timetables in use, with a copy and a known place, are listed', () => {
  const listed = listedIn(csv(CITY, 'r,gtfs_rt,City Transit,,https://x.test/r,,39.5,39.9,-105.2,-104.7,active', 'o,gtfs,Old,,https://x.test/o.zip,,39.5,39.9,-105.2,-104.7,deprecated',
    'n,gtfs,No copy,,,,39.5,39.9,-105.2,-104.7,active', 'z,gtfs,Stops at zero,,https://x.test/z.zip,,0,39.9,-105.2,0,active', 'u,gtfs,Nowhere,,https://x.test/u.zip,,,,,,active'))
  assert.deepEqual(listed, [{ id: 'c', agency: 'City Transit', name: '', url: 'https://x.test/c.zip', license: 'https://city.test/terms', box: [-105.2, 39.5, -104.7, 39.9] }])
})
test('a license that is not an address is left out', () => {
  assert.equal(listedIn(csv(CITY.replace('https://city.test/terms', 'javascript:alert(1)')))[0]!.license, '')
})
test('those of about the size of the map come first, and those elsewhere not at all', () => {
  const listed = listedIn(csv('t,gtfs,Trains,,https://x.test/t.zip,,25,48,-124,-70,active', CITY, 's,gtfs,Shuttle,,https://x.test/s.zip,,39.7,39.71,-105,-104.99,active', 'e,gtfs,Elsewhere,,https://x.test/e.zip,,33,34,-119,-118,active'))
  assert.deepEqual(listedNear(listed, [-105.1, 39.6, -104.8, 39.85]).map(({ id }) => id), ['c', 's', 't'])
})
test('agencies are found by the words of their names, wherever they are', () => {
  const listed = listedIn(csv(CITY, 'r,gtfs,Regional Transportation District (RTD),,https://x.test/r.zip,,39.5,39.9,-105.2,-104.7,active', 'n,gtfs,Metro,Rail,https://x.test/n.zip,,33,34,-119,-118,active'))
  assert.deepEqual(['rtd', 'regional dist', 'transit', 'metro rail', 'ity', 'r'].map((text) => listedNamed(listed, text).map(({ id }) => id)), [['r'], ['r'], ['c'], ['n'], [], []])
})
test('a timetable at a single stop is still found', () => {
  const listed = listedIn(csv('p,gtfs,One stop,,https://x.test/p.zip,,39.7,39.7,-105,-105,active'))
  assert.equal(listedNear(listed, [-105.1, 39.6, -104.8, 39.85]).length, 1)
})
test('the last day is the later of both calendars', () => {
  const calendar = 'service_id,monday,start_date,end_date\nA,1,20260101,20261231\nB,1,20260101,20270115\n'
  assert.equal(lastDate({ 'calendar.txt': calendar }), '20270115')
  assert.equal(lastDate({ 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type\nA,20270201,1\n' }), '20270201')
  assert.equal(lastDate({}), null)
})

/** A server that answers with parts of one file, and counts what it sent. */
function serve(file: Uint8Array): () => number {
  let sent = 0
  globalThis.fetch = (async (_: string, { headers }: { headers: Record<string, string> }) => {
    const [, from, to] = /^bytes=(\d*)-(\d+)$/.exec(headers.Range ?? '') ?? []
    const part = to === undefined ? file : from === '' ? file.slice(-Number(to)) : file.slice(Number(from), Number(to) + 1)
    sent += part.length
    return new Response(part as BodyInit, { status: to === undefined ? 200 : 206 })
  }) as typeof fetch
  return () => sent
}
const noise = (size: number) => { let seed = 1; return Uint8Array.from({ length: size }, () => (seed = (seed * 16807) % 2147483647) & 255) }
test('the dates are read without the rest of the file', async () => {
  const sent = serve(zipSync({ 'feed/stop_times.txt': noise(900_000), 'feed/calendar.txt': strToU8('service_id,start_date,end_date\nA,20260101,20270301\n'), 'feed/calendar_dates.txt': [strToU8('service_id,date\n'), { level: 0 }] }))
  assert.equal(await timetableEnd({ url: 'https://x.test/c.zip' }), '20270301')
  assert.ok(sent() < 100_000, `${sent()} bytes`)
})
test('a file that is too large is left alone, and one that is no ZIP says so', async () => {
  serve(zipSync({ 'calendar.txt': noise(5000) }))
  assert.deepEqual(await readZipParts('https://x.test/c.zip', ['calendar.txt'], 1000), {})
  serve(noise(3000))
  await assert.rejects(readZipParts('https://x.test/c.zip', ['calendar.txt'], 1000))
  assert.equal(await timetableEnd({ url: 'https://x.test/c.zip' }), null)
})
test('a failed list or download is told apart from an empty one, and asked for again', async () => {
  globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch
  assert.equal(await timetablesNear({ box: [-105.1, 39.6, -104.8, 39.85] }), null)
  assert.equal(await downloadTimetable({ url: 'https://x.test/c.zip' }), null)
  globalThis.fetch = (async () => new Response(csv(CITY))) as typeof fetch
  assert.equal((await timetablesNear({ box: [-105.1, 39.6, -104.8, 39.85] }))?.length, 1)
  assert.deepEqual(await timetablesNear({ box: [10, 10, 11, 11] }), [])
})
