import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shapesFromKml, writeKml } from '../src/engines/files/kml.ts'
import { FileError } from '../src/engines/files/shapes.ts'
import type { FileShape } from '../src/engines/files/shapes.ts'

const kml = (body: string) => `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${body}</Document></kml>`
const point = '<Point><coordinates>1,2,0</coordinates></Point>'
const line = '<LineString><coordinates>0,0 1,1</coordinates></LineString>'
const square = (x: number) => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${x},0 ${x + 4},0 ${x + 4},4 ${x},0</coordinates></LinearRing></outerBoundaryIs></Polygon>`

test('entities, CDATA, comments, prefixes and folders', () => {
  const { shapes } = shapesFromKml(
    kml(`<!-- <Placemark> --><Folder><Folder><k:Placemark xmlns:k="x"><k:name>A &amp; &lt;B&gt; &quot;C&apos; &#233;&#xE9;<![CDATA[ <&> ]]></k:name>${point}</k:Placemark></Folder></Folder>`),
  )
  assert.deepEqual(shapes.map((shape) => [shape.name, shape.geometry]), [['A & <B> "C\' éé <&>', { type: 'point', at: [1, 2] }]])
})

test('every geometry, holes and MultiGeometry', () => {
  const hole = '<innerBoundaryIs><LinearRing><coordinates>2,1 3,1 3,2 2,1</coordinates></LinearRing></innerBoundaryIs>'
  const holed = square(0).replace('</Polygon>', `${hole}</Polygon>`)
  const { shapes, skipped } = shapesFromKml(
    kml(`<Placemark><name>M</name><MultiGeometry>${point}<MultiGeometry>${line}<LinearRing><coordinates>0,0 1,0 1,1 0,0</coordinates></LinearRing></MultiGeometry>${holed}${square(10)}</MultiGeometry></Placemark><Placemark><name>none</name></Placemark>`),
  )
  assert.equal(skipped, 1)
  assert.deepEqual(shapes.map((shape) => [shape.name, shape.geometry.type]), [['M', 'point'], ['M 2', 'line'], ['M 3', 'line'], ['M 4', 'polygon']])
  const area = shapes[3]!.geometry
  assert.ok(area.type === 'polygon')
  assert.deepEqual(area.parts.map((rings) => rings.length), [2, 1])
})

test('colors are aabbggrr, inline or shared, chosen by kind of shape', () => {
  const style = (id: string) =>
    `<Style id="${id}"><IconStyle><color>ff0000ff</color></IconStyle><LineStyle><color>ff00ff00</color></LineStyle><PolyStyle><color>80ff0000</color></PolyStyle></Style>`
  const pair = (key: string, url: string) => `<Pair><key>${key}</key><styleUrl>#${url}</styleUrl></Pair>`
  const lineOnly = '<Style><LineStyle><color>ff332211</color></LineStyle></Style>'
  const { shapes } = shapesFromKml(
    kml(`${style('s')}<Style id="other"><IconStyle><color>ffffffff</color></IconStyle></Style><StyleMap id="map">${pair('highlight', 'other')}${pair('normal', 's')}</StyleMap>
      <Placemark><styleUrl>#s</styleUrl>${point}</Placemark>
      <Placemark><styleUrl>#map</styleUrl>${line}</Placemark>
      <Placemark><styleUrl>#map</styleUrl>${square(0)}</Placemark>
      <Placemark>${lineOnly}${square(0)}</Placemark>
      <Placemark>${lineOnly}${point}</Placemark>`),
  )
  assert.deepEqual(shapes.map((shape) => shape.color), ['#ff0000', '#00ff00', '#0000ff', '#112233', undefined])
})

test('fields from Data, SimpleData and the description without its tags', () => {
  const { shapes } = shapesFromKml(
    kml(`<Placemark><name>N</name><description><![CDATA[<p>Hello <b>there</b> &amp; bye</p>]]></description>
      <ExtendedData><Data name="riders"><value>12</value></Data><Data name="empty"><value/></Data>
      <SchemaData schemaUrl="#a"><SimpleData name="zone">A</SimpleData></SchemaData></ExtendedData>${point}</Placemark>`),
  )
  assert.deepEqual(shapes[0]!.fields, { name: 'N', riders: 12, zone: 'A', description: 'Hello there & bye' })
})

test('text that is not KML is refused', () => {
  for (const text of ['', 'name,lat\n1,2', '<gpx></gpx>', '<kml><Document></kml>', '<kml>', '<kml></kml><kml></kml>']) {
    assert.throws(() => shapesFromKml(text), (error: unknown) => error instanceof FileError && error.problem === 'unreadable', text)
  }
})

const mixed: FileShape[] = [
  { geometry: { type: 'point', at: [-104.99, 39.74] }, name: 'A & <B> "C" é', color: '#ff8001', fields: { 'a&"<': '<x> & "y"' } },
  { geometry: { type: 'line', path: [[0, 0], [1, 1]] }, name: 'Line', color: '#00ff00', fields: {} },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [4, 0], [4, 4], [0, 0]], [[2, 1], [3, 2], [3, 1], [2, 1]]]] }, name: 'Holed', color: '#0000ff', fields: {} },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] }, name: 'Two', fields: {} },
]

test('round trip', () => {
  const text = writeKml(mixed, 'T & <T>')
  assert.ok(text.includes('<name>T &amp; &lt;T&gt;</name>'))
  assert.ok(text.includes('<color>ff0180ff</color>'))
  const back = shapesFromKml(text)
  assert.equal(back.skipped, 0)
  assert.deepEqual(back.shapes, mixed.map((shape) => ({ ...shape, fields: { name: shape.name, ...shape.fields } })))
})

test('plain numbers in fields are numbers', () => {
  const { shapes: [shape] } = shapesFromKml('<kml><Placemark><name>15</name><ExtendedData><Data name="riders"><value>1250</value></Data><Data name="code"><value>007</value></Data></ExtendedData><Point><coordinates>-105,39.7</coordinates></Point></Placemark></kml>')
  assert.deepEqual([shape!.name, shape!.fields], ['15', { name: '15', riders: 1250, code: '007' }])
})
