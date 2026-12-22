import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkGolden } from './golden.ts'
import { formatValue, numericValue, parseGeometryBlob, pickColorField, resolveProjection, rowToProperties, transformGeometry, wkbToGeoJSON } from '../src/engines/gpkgReader.ts'
import type { CellValue, Column, Geometry, Position } from '../src/engines/gpkgReader.ts'

// The recorded cases pass plain JSON, so these accept hex or JSON text and do the conversion here.
function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) throw new Error('Bad hex')
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

const parseGeometryHex = (hex: string) => parseGeometryBlob(hexToBytes(hex))

// Raw WKB with no GeoPackage header, for checking how many bytes the walk consumes.
const wkbHexToGeoJSON = (hex: string) => {
  const bytes = hexToBytes(hex)
  return wkbToGeoJSON(new DataView(bytes.buffer), 0)
}

// A parse error comes back as data, so a recorded case can pin the message.
function tryParseGeometryHex(hex: string) {
  try {
    return parseGeometryHex(hex)
  } catch (e) {
    return { error: (e as Error).message }
  }
}

const rowToPropertiesJSON = (columnsJson: string, valuesJson: string) =>
  rowToProperties(JSON.parse(columnsJson) as Column[], JSON.parse(valuesJson) as CellValue[])

// An affine stand-in for the projection library: scale, then offset.
const transformGeometryAffine = (geometry: Geometry | null, sx: number, sy: number, dx: number, dy: number) =>
  transformGeometry(geometry, (c): Position => [c[0] * sx + dx, c[1] * sy + dy])

test('a MultiPoint drops an empty member and keeps the rest', () => {
  // Hand-built, little-endian: GP header (flags 01, SRS 4326), then MultiPoint of two Points,
  // the first NaN (an empty Point, dropped) and the second (3, 4).
  const hex = '47500001e6100000' + '0104000000' + '02000000' +
    '0101000000' + '000000000000f87f000000000000f87f' +
    '0101000000' + '00000000000008400000000000001040'
  assert.deepEqual(parseGeometryHex(hex), { geometry: { type: 'MultiPoint', coordinates: [[3, 4]] }, empty: false, skipped: null })
})

test('a BLOB value is dropped from a row even when its column is declared TEXT', () => {
  // Values can arrive as Uint8Array whatever the declared type, and a popup cannot show them.
  const columns: Column[] = [
    { name: 'raw', type: 'TEXT', pk: 0, isGeom: false },
    { name: 't', type: 'TEXT', pk: 0, isGeom: false }
  ]
  assert.deepEqual(rowToProperties(columns, [new Uint8Array([0, 1]), 'kept']), { t: 'kept' })
})

test('a non-integer number prints with three decimals and an integer without', () => {
  // Hand-worked: 2.0004 * 1000 = 2000.4, rounds to 2000, and divided by 1000 is 2; 2.0006 gives 2.001.
  assert.equal(formatValue(2.0004), '2')
  assert.equal(formatValue(2.0006), '2.001')
  assert.equal(formatValue(true), 'true')
})

await checkGolden('gpkg-reader', {
  'GpkgReader.parseGeometryHex': parseGeometryHex,
  'GpkgReader.tryParseGeometryHex': tryParseGeometryHex,
  'GpkgReader.wkbHexToGeoJSON': wkbHexToGeoJSON,
  'GpkgReader.rowToPropertiesJSON': rowToPropertiesJSON,
  'GpkgReader.resolveProjection': resolveProjection,
  'GpkgReader.transformGeometryAffine': transformGeometryAffine,
  'GpkgReader.numericValue': numericValue,
  'GpkgReader.pickColorField': pickColorField,
  'GpkgReader.formatValue': formatValue
})
