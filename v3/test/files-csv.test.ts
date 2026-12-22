import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placeColumns, readTable, shapesFrom, writeCsv } from '../src/engines/files/csv.ts'
import { nameField, toHex } from '../src/engines/files/fields.ts'
import type { FileShape } from '../src/engines/files/shapes.ts'

const read = (text: string) => {
  const table = readTable(text)
  return shapesFrom(table, placeColumns(table)!)
}

test('the name column: known names in order, then one ending or starting with "name"', () => {
  assert.equal(nameField(['title', 'Label', 'ROUTE_NAME', 'route_long_name', 'Stop_Name', 'NAME']), 'NAME')
  assert.equal(nameField(['title', 'Label', 'ROUTE_NAME', 'route_long_name', 'Stop_Name']), 'Stop_Name')
  assert.equal(nameField(['title', 'Label', 'ROUTE_NAME', 'route_long_name']), 'route_long_name')
  assert.equal(nameField(['title', 'Label', 'ROUTE_NAME']), 'ROUTE_NAME')
  assert.equal(nameField(['title', 'Label']), 'Label')
  assert.equal(nameField(['id', 'title']), 'title')
  assert.equal(nameField(['id', 'NAMELSAD']), 'NAMELSAD')
  assert.equal(nameField(['id', 'STATION_NAME']), 'STATION_NAME')
  assert.equal(nameField(['id', 'code']), undefined)
})

test('colors become lower-case #rrggbb', () => {
  assert.equal(toHex('#AbC'), '#aabbcc')
  assert.equal(toHex('#A1B2C3'), '#a1b2c3')
  assert.equal(toHex('A1B2C3'), '#a1b2c3')
  for (const bad of ['abc', 'red', '#abcd', '', 12, null, undefined]) assert.equal(toHex(bad), undefined, String(bad))
})

test('quotes, doubled quotes, breaks inside quotes, CRLF, a byte order mark and blank lines', () => {
  assert.deepEqual(readTable('\uFEFFa,b,c\r\n"x, y","say ""hi""","two\r\nlines"\r\n\r\n1,2,3\r\n'), {
    columns: ['a', 'b', 'c'],
    rows: [['x, y', 'say "hi"', 'two\r\nlines'], ['1', '2', '3']],
  })
})

test('the separator is guessed from the first line, ignoring quotes', () => {
  assert.deepEqual(readTable('"a,b,c";d\n1;2').columns, ['a,b,c', 'd'])
  assert.deepEqual(readTable('a\t"b;;;"\n1\t2'), { columns: ['a', 'b;;;'], rows: [['1', '2']] })
  assert.deepEqual(readTable('a,b\n1;2,3').rows, [['1;2', '3']])
})

test('short rows are filled and column names are trimmed and made unique', () => {
  const table = readTable(' a ,a,,b\n1')
  assert.deepEqual(table.rows, [['1', '', '', '']])
  assert.equal(table.columns[0], 'a')
  assert.equal(table.columns[3], 'b')
  assert.equal(new Set(table.columns).size, 4)
  assert.ok(table.columns.every((column) => column))
})

test('place columns are found by name, whatever the case', () => {
  assert.deepEqual(placeColumns(readTable('Stop_Lat,STOP_LON\n39,-104')), { lat: 'Stop_Lat', lng: 'STOP_LON' })
  assert.deepEqual(placeColumns(readTable('point_y,point_x\n39,-104')), { lat: 'point_y', lng: 'point_x' })
  assert.deepEqual(placeColumns(readTable('y,x\n39,-104')), { lat: 'y', lng: 'x' })
  assert.equal(placeColumns(readTable('y,x\n1700000,3100000')), null)
  assert.equal(placeColumns(readTable('y,x\n91,10')), null)
  assert.equal(placeColumns(readTable('lat,name\n39,A')), null)
  assert.equal(placeColumns(readTable('geometry\nsomething')), null)
  assert.deepEqual(placeColumns(readTable('the_geom\n"POINT (1 2)"')), { wkt: 'the_geom' })
  assert.deepEqual(placeColumns(readTable('lat,lon,geom\n1,2,"POINT (1 2)"')), { lat: 'lat', lng: 'lon', wkt: 'geom' })
})

test('other columns become fields, numbers only when plainly numbers', () => {
  const { shapes, skipped } = read('stop_name,lat,lon,color,n,code,long_id,exact,empty\n007,39.5,-104.5,#F00,-2.50,007,1234567890123456,123456789012345,\nB,,-104,red,0.5,0,1,2,x')
  assert.equal(skipped, 1)
  assert.deepEqual(shapes, [
    {
      geometry: { type: 'point', at: [-104.5, 39.5] },
      name: '007',
      color: '#ff0000',
      fields: { stop_name: '007', n: -2.5, code: '007', long_id: '1234567890123456', exact: 123456789012345 },
    },
  ])
})

test('a color that is not a color stays a field', () => {
  assert.deepEqual(read('lat,lon,color\n1,2,red').shapes, [{ geometry: { type: 'point', at: [2, 1] }, fields: { color: 'red' } }])
})

test('rows outside the world are skipped and counted', () => {
  const { shapes, skipped } = read('lat,lon\n95,10\n10,200\nabc,1\n10,20\n11,21')
  assert.equal(skipped, 3)
  assert.equal(shapes.length, 2)
})

test('well-known text wins, and latitude and longitude fill in where it is empty', () => {
  const { shapes, skipped } = read('name,lat,lon,wkt\nA,1,2,"LINESTRING Z (0 0 5, 1 1 5)"\nB,1,2,\nC,,,"MULTIPOINT ((3 4), (5 6))"\nD,,,"LINESTRING (0 0)"')
  assert.equal(skipped, 1)
  assert.deepEqual(shapes.map((shape) => [shape.name, shape.geometry]), [
    ['A', { type: 'line', path: [[0, 0], [1, 1]] }],
    ['B', { type: 'point', at: [2, 1] }],
    ['C', { type: 'point', at: [3, 4] }],
    ['C 2', { type: 'point', at: [5, 6] }],
  ])
  assert.deepEqual(shapes[0]!.fields, { name: 'A' })
})

const mixed: FileShape[] = [
  { geometry: { type: 'point', at: [-104.99, 39.74] }, name: 'A & <B> "C" é', color: '#ff0000', fields: { riders: 12 } },
  { geometry: { type: 'line', path: [[0, 0], [1, 1]] }, name: 'Line', color: '#00ff00', fields: { note: 'x, "y"' } },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [4, 0], [4, 4], [0, 0]], [[2, 1], [3, 1], [3, 2], [2, 1]]]] }, name: 'Holed', fields: {} },
  { geometry: { type: 'polygon', parts: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] }, name: 'Two', fields: {} },
]

test('round trip', () => {
  const back = read(writeCsv(mixed))
  assert.equal(back.skipped, 0)
  assert.deepEqual(back.shapes, mixed.map((shape) => ({ ...shape, fields: { name: shape.name, ...shape.fields } })))
})

test('columns: the geometry one is left out for points, and a field of the same name is not written twice', () => {
  const point: FileShape = { geometry: { type: 'point', at: [2, 1] }, name: 'A', fields: { name: 'old', latitude: 9, z: 'q' } }
  assert.equal(writeCsv([point]), 'name,color,latitude,longitude,z\r\nA,,1,2,q\r\n')
  assert.equal(writeCsv([mixed[1]!]), 'name,color,latitude,longitude,geometry,note\r\nLine,#00ff00,,,"LINESTRING (0 0, 1 1)","x, ""y"""\r\n')
})

test('cells a spreadsheet would run are guarded, and read back without the guard', () => {
  const fields = { a: '=1+1', b: '+x', c: '-y', d: '@z', e: -5, f: '-3.5' }
  const text = writeCsv([{ geometry: { type: 'point', at: [2, 1] }, fields }])
  assert.equal(text.split('\r\n')[1], ",,1,2,'=1+1,'+x,'-y,'@z,-5,-3.5")
  assert.deepEqual(readTable(text).rows[0], ['', '', '1', '2', '=1+1', '+x', '-y', '@z', '-5', '-3.5'])
})

test('a file with every place out of range is in another projection', () => {
  const read = (text: string) => { const table = readTable(text); return shapesFrom(table, { lat: 'lat', lng: 'lng' }) }
  assert.throws(() => read('lat,lng\n1700000,3140000\n1700100,3140100'), { problem: 'projection' })
  assert.deepEqual([read('lat,lng\n1700000,3140000\n39.7,-105').shapes.length, read('lat,lng\n1700000,3140000\n39.7,-105').skipped], [1, 1])
  assert.equal(read('lat,lng\n,\n').skipped, 1)
})
