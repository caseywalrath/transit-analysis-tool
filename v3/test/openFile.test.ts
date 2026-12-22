import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { openFiles, type GivenFile } from '../src/data/openFile.ts'
import { writeFile, type ShapeFormat } from '../src/data/writeFile.ts'
import { brokenLinks } from '../src/project/check.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import { sampleProject } from './fixtures/sample.ts'

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url))
const file = (name: string, data: string | Uint8Array): GivenFile => ({ name, data: new Blob([data as BlobPart]) })
const open = (...files: GivenFile[]) => openFiles({ files })
const zip = (contents: Record<string, string | Uint8Array>) => zipSync(Object.fromEntries(Object.entries(contents).map(([name, data]) => [name, typeof data === 'string' ? strToU8(data) : data])))
const point = (name: string) => JSON.stringify({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [-105, 39.7] } })
const KML = '<kml><Placemark><name>K</name><Point><coordinates>-105,39.7</coordinates></Point></Placemark></kml>'

test('files are recognized by what is in them', async () => {
  const { sets, unread } = await open(file('a.txt', point('A')), file('b.dat', `\uFEFF${KML}`), file('c', 'name;lat;lng\nC;39.7;-105'), file('d.zip', zip({ 'doc.kml': KML, 'images/icon.png': new Uint8Array([137, 80, 78, 71, 0]) })))
  assert.deepEqual(unread, [])
  assert.deepEqual(sets.map(({ name, shapes }) => [name, shapes.map((shape) => shape.name)]).sort(), [['a', ['A']], ['b', ['K']], ['c', ['C']], ['d', ['K']]])
})

test('shapefiles are read from a ZIP or as loose parts, and converted from feet', async () => {
  const expected = (JSON.parse(fixture('files/expected.json').toString()) as Record<string, [number, number][][]>)['lines-feet']!
  const packed = fixture('files/lines-feet.zip')
  const parts = Object.entries(unzipSync(packed)).map(([name, bytes]) => file(name, bytes))
  const [zipped, loose] = [await open(file('lines-feet.zip', packed)), await open(...parts)]
  assert.equal(zipped.sets.length, 1)
  assert.deepEqual(loose, zipped)
  const paths = zipped.sets[0]!.shapes.map(({ geometry }) => (geometry.type === 'line' ? geometry.path : []))
  assert.deepEqual(paths.map((path) => path.map((at) => at.map((value) => Number(value.toFixed(5))))), expected)
  // Several in one ZIP stay apart.
  const both = zip({ ...unzipSync(fixture('files/stops.zip')), ...unzipSync(fixture('files/areas.zip')) })
  assert.equal((await open(file('gis.zip', both))).sets.length, 2)
})

test('a CSV without clear place columns waits to be told them', async () => {
  const given = file('trees.csv', 'kind,northing,easting\nElm,39.7,-105\nOak,39.8,-105.1\n')
  const [set] = (await open(given)).sets
  assert.deepEqual([set!.shapes, set!.table], [[], { columns: ['kind', 'northing', 'easting'], places: null }])
  const [placed] = (await openFiles({ files: [given], places: { trees: { lat: 'northing', lng: 'easting' } } })).sets
  assert.deepEqual(placed!.shapes.map(({ geometry }) => geometry), [{ type: 'point', at: [-105, 39.7] }, { type: 'point', at: [-105.1, 39.8] }])
})

test('Excel text in other encodings', async () => {
  const utf16 = new Uint8Array(new Uint16Array([0xfeff, ...'name\tlat\tlng\nCafé\t39.7\t-105'].map((char) => (typeof char === 'number' ? char : char.charCodeAt(0)))).buffer)
  const latin = Uint8Array.from('name,lat,lng\nCaf\xe9,39.7,-105', (char) => char.charCodeAt(0))
  for (const bytes of [utf16, latin]) assert.equal((await open(file('a.csv', bytes))).sets[0]!.shapes[0]!.name, 'Café')
})

test('what cannot be read is named, with the reason', async () => {
  const feed = zip({ 'stops.txt': 'stop_id,stop_lat,stop_lon\n1,39.7,-105', 'stop_times.txt': 'trip_id\n1' })
  const { sets, unread } = await open(
    file('photo.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0])), file('feed.zip', feed), file('notes.txt', 'Call Casey'),
    file('empty.geojson', '{"type":"FeatureCollection","features":[]}'), file('feet.csv', 'lat,lng\n1700000,3140000'), file('bad.json', '{"a":'),
    file('cut.zip', zip({ a: 'b' }).slice(0, 40)), file('stray.dbf', new Uint8Array(40)), file('session.json', '{"version":9,"points":[]}'), file('good.json', point('G')),
  )
  assert.deepEqual(sets.map(({ name }) => name), ['good'])
  assert.deepEqual(Object.fromEntries(unread.map(({ name, problem }) => [name, problem])), {
    'photo.png': 'unreadable', 'feed.zip': 'unreadable', 'notes.txt': 'unreadable', 'empty.geojson': 'empty', 'feet.csv': 'projection', 'bad.json': 'unreadable',
    'cut.zip': 'unreadable', 'stray.dbf': 'unreadable', 'session.json': 'newer',
  })
})

test('a session of the current app opens as a project', async () => {
  const { project } = await open(file('My plan.json', fixture('sessions/drawn.json')))
  assert.equal(project!.project.name, 'My plan')
  assert.equal(Object.keys(project!.project.transitRoutes).length, 7)
})

test('a project file holds the project and its files', async () => {
  const project = sampleProject()
  project.files.f = { id: 'f', name: 'parks', kind: 'data', bytes: 3 }
  project.layers.parks = { id: 'parks', name: 'Parks', source: { kind: 'shapes', fileId: 'f', has: ['polygon'] } }
  project.order.push('parks')
  const packed = new Uint8Array(await (await writeFile({ format: 'project', project, files: [{ id: 'f', data: new Blob(['abc']) }] })).arrayBuffer())
  const back = (await open(file('x.transitproject', packed))).project!
  assert.deepEqual(back.project, project)
  assert.deepEqual(brokenLinks(back.project), [])
  assert.deepEqual(back.files.map(({ id, bytes }) => [id, new TextDecoder().decode(bytes)]), [['f', 'abc']])
  const { 'project.json': json } = unzipSync(packed)
  assert.equal((await open(file('x', zipSync({ 'project.json': json! })))).unread[0]!.problem, 'damaged')
})

test('an export holds transit routes by direction, and what is drawn', () => {
  const project = sampleProject()
  const all = shapesOut(project, project.order.filter((id) => !['colfax-path', 'broadway-path'].includes(id)))
  const routes = all.filter(({ fields }) => fields.type === 'Transit route')
  assert.deepEqual(routes.map(({ name, fields }) => [fields.number, name, fields.direction, fields.trips]), [['15', 'Colfax', 'Eastbound', 64], ['15', 'Colfax', 'Westbound', 64], ['0', 'Broadway', 'Southbound', 64], ['0', 'Broadway', 'Northbound', 64]])
  assert.ok(routes[0]!.geometry.type === 'line' && routes[1]!.geometry.type === 'line')
  assert.deepEqual(routes[1]!.geometry.path, routes[0]!.geometry.path.toReversed())
  assert.deepEqual(all.find(({ name }) => name === 'Colfax & Broadway')!.fields, { type: 'Stop', routes: '15, 0' })
  assert.equal(all.length, 4 + project.order.length - 1 - 2 - 2)
  // One transit route by itself brings its stops and not its drawing.
  assert.deepEqual(shapesOut(project, ['r15']).map(({ name }) => name), ['Colfax', 'Colfax', 'Colfax & Federal', 'Colfax & Broadway', 'Colfax & York'])
  assert.deepEqual(shapesOut(project, ['colfax-path']).map(({ fields }) => fields.type), ['Route'])
})

test('every export can be opened again', async () => {
  const project = sampleProject()
  const shapes = shapesOut(project, project.order.filter((id) => !['colfax-path', 'broadway-path'].includes(id)))
  const count = (of: readonly { geometry: { type: string } }[]) => ['point', 'line', 'polygon'].map((type) => of.filter(({ geometry }) => geometry.type === type).length)
  for (const format of ['geojson', 'csv', 'kml', 'shapefile'] satisfies ShapeFormat[]) {
    const { sets, unread } = await openFiles({ files: [{ name: `out.${format}`, data: await writeFile({ format, shapes, title: 'Colfax study' }) }] })
    assert.deepEqual(unread, [], format)
    const back = sets.flatMap((set) => set.shapes)
    assert.deepEqual(count(back), count(shapes), format)
    const line = back.find(({ geometry }) => geometry.type === 'line')!
    assert.deepEqual([line.name, line.color, line.fields.mode, line.fields.trips], ['Colfax', '#1f6fb2', 'Bus', 64], format)
  }
})
