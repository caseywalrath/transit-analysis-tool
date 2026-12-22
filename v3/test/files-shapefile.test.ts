import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { unzipSync } from 'fflate'
import proj4 from 'proj4'
import { FileError } from '../src/engines/files/shapes.ts'
import type { FileShape } from '../src/engines/files/shapes.ts'
import { shapesFromShapefile, writeShapefiles } from '../src/engines/files/shapefile.ts'

const fixture = (name: string) => readFileSync(new URL(`fixtures/files/${name}`, import.meta.url))
const unzip = (name: string) => {
  const files = unzipSync(fixture(`${name}.zip`))
  const get = (extension: string) => Object.entries(files).find(([path]) => path.endsWith(extension))?.[1]
  return { shp: get('.shp')!, dbf: get('.dbf'), prj: new TextDecoder().decode(get('.prj')), cpg: get('.cpg') && new TextDecoder().decode(get('.cpg')) }
}
const problem = (kind: string) => (error: unknown) => error instanceof FileError && error.problem === kind

test('points, their values and a null shape', () => {
  const { shp, dbf, cpg } = unzip('stops')
  for (const encoding of [cpg, undefined, 'no such code page']) {
    const { shapes, skipped } = shapesFromShapefile(shp, dbf, { encoding })
    assert.equal(skipped, 1)
    assert.deepEqual(shapes.map((shape) => shape.name), ['Broadway', 'Café Franklin'])
    assert.deepEqual(shapes.map((shape) => shape.fields), [
      { STOP_NAME: 'Broadway', BOARDINGS: 1250, SHARE: 3.5, SHELTER: true, OPENED: '2019-05-01' },
      { STOP_NAME: 'Café Franklin', BOARDINGS: 80, SHARE: 0.25, SHELTER: false, OPENED: '2019-05-01' },
    ])
  }
})

test('a polygon with a hole and a polygon of two areas', () => {
  const { shp, dbf } = unzip('areas')
  const { shapes } = shapesFromShapefile(shp, dbf)
  assert.deepEqual(
    shapes.map((shape) => [shape.name, shape.geometry.type === 'polygon' && shape.geometry.parts.map((rings) => rings.length)]),
    [['Ring', [2]], ['Two', [1, 1]]],
  )
})

test('a projected file needs converting', () => {
  const { shp, dbf, prj } = unzip('lines-feet')
  assert.throws(() => shapesFromShapefile(shp, dbf), problem('projection'))
  const convert = proj4(prj, 'WGS84')
  const { shapes } = shapesFromShapefile(shp, dbf, { toLngLat: (place) => convert.forward(place) })
  const expected = (JSON.parse(fixture('expected.json').toString()) as Record<string, number[][][]>)['lines-feet']!
  const paths = shapes.map((shape) => (shape.geometry.type === 'line' ? shape.geometry.path : []))
  assert.deepEqual(paths.map((path) => path.length), expected.map((path) => path.length))
  paths.forEach((path, i) => path.forEach((place, j) => place.forEach((value, k) => assert.ok(Math.abs(value - expected[i]![j]![k]!) <= 2e-7))))
})

test('bytes that are not a shapefile are refused', () => {
  assert.throws(() => shapesFromShapefile(new Uint8Array(200)), problem('unreadable'))
  assert.throws(() => shapesFromShapefile(unzip('areas').shp.slice(0, 150)), problem('unreadable'))
})

const mixed: FileShape[] = [
  { geometry: { type: 'point', at: [-104.99, 39.74] }, name: 'A & <B> "C" é', color: '#ff0000', fields: { riders: 12 } },
  { geometry: { type: 'line', path: [[0, 0], [1, 1]] }, name: 'Line', color: '#00ff00', fields: {} },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [4, 0], [4, 4], [0, 0]], [[2, 1], [3, 2], [3, 1], [2, 1]]]] }, name: 'Holed', color: '#0000ff', fields: {} },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] }, name: 'Two', fields: {} },
]

const readBack = (files: Map<string, Uint8Array>, base: string) => shapesFromShapefile(files.get(`${base}.shp`)!, files.get(`${base}.dbf`), { encoding: 'UTF-8' })

test('round trip, one set of files for each kind', () => {
  const files = writeShapefiles(mixed, 'a/b:c')
  const names = ['points', 'lines', 'polygons'].flatMap((kind) => ['shp', 'shx', 'dbf', 'prj', 'cpg'].map((extension) => `a-b-c-${kind}.${extension}`))
  assert.deepEqual([...files.keys()], names)
  assert.equal(new TextDecoder().decode(files.get('a-b-c-points.cpg')), 'UTF-8')
  assert.match(new TextDecoder().decode(files.get('a-b-c-points.prj')), /WGS_1984/)
  const back = ['points', 'lines', 'polygons'].flatMap((kind) => readBack(files, `a-b-c-${kind}`).shapes)
  // Areas come back with outlines clockwise and holes counterclockwise.
  const wound: FileShape[] = [
    mixed[0]!,
    mixed[1]!,
    { ...mixed[2]!, geometry: { type: 'polygon', parts: [[[[0, 0], [4, 4], [4, 0], [0, 0]], [[2, 1], [3, 1], [3, 2], [2, 1]]]] } },
    { ...mixed[3]!, geometry: { type: 'polygon', parts: [[[[0, 0], [1, 1], [1, 0], [0, 0]]], [[[5, 5], [6, 6], [6, 5], [5, 5]]]] } },
  ]
  assert.deepEqual(back, wound.map((shape) => ({ ...shape, fields: { name: shape.name, ...shape.fields } })))
})

test('column names, types and widths', () => {
  const at: FileShape['geometry'] = { type: 'point', at: [1, 2] }
  const files = writeShapefiles(
    [
      { geometry: at, name: 'one', fields: { 'population 2020': 3.5, population_2021: 'x', long: 'é'.repeat(200), n: 2 } },
      { geometry: at, fields: { 'population 2020': 0.25, population_2021: 7, n: 10 } },
    ],
    'only',
  )
  assert.deepEqual([...files.keys()], ['only.shp', 'only.shx', 'only.dbf', 'only.prj', 'only.cpg'])
  const dbf = files.get('only.dbf')!
  const columns = []
  for (let at = 32; dbf[at] !== 0x0d; at += 32) {
    const name = new TextDecoder().decode(dbf.subarray(at, at + 11)).replace(/\0+$/, '')
    columns.push([name, String.fromCharCode(dbf[at + 11]!), dbf[at + 16], dbf[at + 17]])
  }
  assert.deepEqual(columns, [
    ['name', 'C', 3, 0],
    ['color', 'C', 1, 0],
    ['population', 'N', 4, 2],
    ['populati_1', 'C', 1, 0],
    // 127 two-byte letters: a 128th would pass 254 bytes.
    ['long', 'C', 254, 0],
    ['n', 'N', 2, 0],
  ])
  const { shapes } = readBack(files, 'only')
  assert.deepEqual(shapes.map((shape) => shape.fields), [
    { name: 'one', population: 3.5, populati_1: 'x', long: 'é'.repeat(127), n: 2 },
    { population: 0.25, populati_1: '7', n: 10 },
  ])
})
