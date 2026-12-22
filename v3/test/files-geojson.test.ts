import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shapesFromGeoJson, toGeoJson } from '../src/engines/files/geojson.ts'
import { FileError } from '../src/engines/files/shapes.ts'
import type { FileShape } from '../src/engines/files/shapes.ts'

const feature = (geometry: unknown, properties: unknown = {}) => ({ type: 'Feature', geometry, properties })
const problem = (kind: string) => (error: unknown) => error instanceof FileError && error.problem === kind

test('a bare geometry, a feature and a geometry collection', () => {
  const point = { type: 'Point', coordinates: [1, 2, 300] }
  const shape = { geometry: { type: 'point', at: [1, 2] }, fields: {} }
  assert.deepEqual(shapesFromGeoJson(point), { shapes: [shape], skipped: 0 })
  assert.deepEqual(shapesFromGeoJson(feature(point, null)).shapes, [shape])
  assert.deepEqual(shapesFromGeoJson({ type: 'GeometryCollection', geometries: [point, point] }).shapes, [shape, shape])
})

test('parts of multi-geometries are numbered, and a multipolygon stays one shape', () => {
  const lines = shapesFromGeoJson(feature({ type: 'MultiLineString', coordinates: [[[0, 0], [1, 1]], [[2, 2], [3, 3]], [[4, 4], [5, 5]]] }, { name: 'L' }))
  assert.deepEqual(lines.shapes.map((shape) => shape.name), ['L', 'L 2', 'L 3'])
  const areas = shapesFromGeoJson(feature({ type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] }))
  assert.equal(areas.shapes.length, 1)
  assert.equal(areas.shapes[0]!.geometry.type === 'polygon' && areas.shapes[0]!.geometry.parts.length, 2)
})

test('rings are closed; short rings, short lines and missing geometry are skipped and counted', () => {
  const open = shapesFromGeoJson({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1]]] })
  assert.deepEqual(open.shapes[0]!.geometry, { type: 'polygon', parts: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] })
  const bad = shapesFromGeoJson({
    type: 'FeatureCollection',
    features: [feature({ type: 'Polygon', coordinates: [[[0, 0], [1, 0]]] }), feature({ type: 'LineString', coordinates: [[0, 0]] }), feature(null)],
  })
  assert.deepEqual(bad, { shapes: [], skipped: 3 })
})

test('color comes from the first usable color key; what is not a color stays a field', () => {
  const { shapes } = shapesFromGeoJson(
    feature({ type: 'Point', coordinates: [0, 0] }, { color: 'red', 'marker-color': '#0F0', stroke: '#000000', fill: 'x', Title: 'T', tags: { a: [1] }, none: null, blank: '', on: false }),
  )
  assert.deepEqual(shapes, [{ geometry: { type: 'point', at: [0, 0] }, name: 'T', color: '#00ff00', fields: { color: 'red', fill: 'x', Title: 'T', tags: '{"a":[1]}', on: false } }])
})

test('one place out of range is a mistake in its shape', () => {
  const at = (...coordinates: number[]) => feature({ type: 'Point', coordinates })
  const read = (...features: unknown[]) => shapesFromGeoJson({ type: 'FeatureCollection', features })
  // What some programs write for a point that has none.
  const { shapes, skipped } = read(at(-105, 39.7), at(-1.7976931348623157e308, -1.7976931348623157e308))
  assert.deepEqual([shapes.length, skipped], [1, 1])
  assert.throws(() => read(at(0, 0), at(3140000, 1700000), at(3140100, 1700100)), problem('projection'))
})
test('other projections and things that are not GeoJSON are refused', () => {
  const point = { type: 'Point', coordinates: [0, 0] }
  for (const coordinates of [[181, 0], [0, -91], [3100000, 1700000]]) assert.throws(() => shapesFromGeoJson({ type: 'Point', coordinates }), problem('projection'))
  const crs = (name: string) => ({ ...point, crs: { type: 'name', properties: { name } } })
  for (const name of ['urn:ogc:def:crs:OGC:1.3:CRS84', 'urn:ogc:def:crs:EPSG::4326', 'EPSG:4326']) assert.equal(shapesFromGeoJson(crs(name)).shapes.length, 1, name)
  assert.throws(() => shapesFromGeoJson(crs('urn:ogc:def:crs:EPSG::26913')), problem('projection'))
  for (const data of [null, 'text', [], {}, { type: 'Topology' }, { type: 'FeatureCollection' }]) assert.throws(() => shapesFromGeoJson(data), problem('unreadable'))
})

const mixed: FileShape[] = [
  { geometry: { type: 'point', at: [-104.99, 39.74] }, name: 'A & <B> "C" é', color: '#ff0000', fields: { riders: 12 } },
  { geometry: { type: 'line', path: [[0, 0], [1, 1]] }, name: 'Line', color: '#00ff00', fields: {} },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [4, 0], [4, 4], [0, 0]], [[2, 1], [3, 2], [3, 1], [2, 1]]]] }, name: 'Holed', color: '#0000ff', fields: {} },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] }, name: 'Two', fields: {} },
]

test('round trip', () => {
  const back = shapesFromGeoJson(JSON.parse(JSON.stringify(toGeoJson(mixed))))
  assert.equal(back.skipped, 0)
  assert.deepEqual(back.shapes, mixed.map((shape) => ({ ...shape, fields: { name: shape.name, ...shape.fields } })))
})

test('writing: color keys by kind, ring direction, and one area as a Polygon', () => {
  const clockwise: FileShape = { geometry: { type: 'polygon', parts: [[[[0, 0], [0, 4], [4, 4], [0, 0]], [[1, 2], [2, 3], [1, 3], [1, 2]]]] }, color: '#123456', fields: { name: 'kept' } }
  const [point, line, area, two] = [mixed[0]!, mixed[1]!, clockwise, mixed[3]!].map((shape) => toGeoJson([shape]).features[0]!)
  assert.deepEqual(point!.properties, { name: 'A & <B> "C" é', 'marker-color': '#ff0000', riders: 12 })
  assert.deepEqual(line!.properties, { name: 'Line', stroke: '#00ff00' })
  assert.deepEqual(area!.properties, { stroke: '#123456', fill: '#123456', name: 'kept' })
  // Outer ring counterclockwise, hole clockwise.
  assert.deepEqual(area!.geometry, { type: 'Polygon', coordinates: [[[0, 0], [4, 4], [0, 4], [0, 0]], [[1, 2], [1, 3], [2, 3], [1, 2]]] })
  assert.equal(two!.geometry.type, 'MultiPolygon')
})
