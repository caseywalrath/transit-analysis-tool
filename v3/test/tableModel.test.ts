import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellText, filterRows, parseTSV, pasteChanges, readCell, sortRows, toCSV, toHTML, toTSV, visibleRange } from '../src/ui/table/tableModel.ts'
import type { Column } from '../src/ui/table/tableModel.ts'

interface Row { id: string; name: string | null; speed: number | null; mode: string }

const name: Column<Row> = { id: 'name', label: 'Name', value: (row) => row.name, edit: { kind: 'text' } }
const speed: Column<Row> = { id: 'speed', label: 'Speed', value: (row) => row.speed, edit: { kind: 'number', min: 1, max: 60, optional: true } }
const mode: Column<Row> = {
  id: 'mode',
  label: 'Mode',
  value: (row) => row.mode,
  edit: { kind: 'choice', options: [{ value: 'bus', label: 'Bus' }, { value: 'lr', label: 'Light rail' }] },
  canEdit: (row) => row.id !== 'c',
}
const fixed: Column<Row> = { id: 'id', label: 'Id', value: (row) => row.id }
const columns = [name, fixed, speed, mode]
const rows: Row[] = [
  { id: 'a', name: 'Route 10', speed: 12.5, mode: 'bus' },
  { id: 'b', name: 'Route 2', speed: null, mode: 'lr' },
  { id: 'c', name: null, speed: 9, mode: 'bus' },
  { id: 'd', name: 'Route 2', speed: 30, mode: 'bus' },
]
const ids = (list: Row[]) => list.map((row) => row.id).join('')

test('text sorts by number inside it, ties keep their order and blanks stay last', () => {
  assert.equal(ids(sortRows(rows, name, 'up')), 'bdac')
  assert.equal(ids(sortRows(rows, name, 'down')), 'abdc')
  assert.equal(ids(sortRows(rows, speed, 'up')), 'cadb')
  assert.equal(ids(sortRows(rows, speed, 'down')), 'dacb')
  assert.equal(ids(rows), 'abcd')
})

test('rows are filtered by what each column shows, whole numbers before parts of them', () => {
  const by = (typed: Record<string, string>) => ids(filterRows(rows, columns, typed))
  assert.equal(by({}), 'abcd')
  assert.equal(by({ name: ' ROUTE 1 ' }), 'a')
  assert.equal(by({ mode: 'light' }), 'b', 'by its label')
  assert.equal(by({ name: 'route 2', mode: 'bus' }), 'd')
  assert.equal(by({ speed: '>=12.5' }), 'ad')
  assert.equal(by({ speed: '< 10' }), 'c')
  assert.equal(by({ speed: '9' }), 'c')
  assert.equal(by({ speed: '1' }), 'a', 'as far as it is typed')
  const served: Column<string> = { id: 'routes', label: 'Transit routes', value: (row) => row, isList: true }
  const stops = ['2, 200', '20, 200', '15, 209']
  const on = (text: string) => filterRows(stops, [served], { routes: text })
  assert.deepEqual(on('2'), ['2, 200'])
  assert.deepEqual(on('20'), ['20, 200'])
  assert.deepEqual(on('200'), ['2, 200', '20, 200'])
  assert.deepEqual(on('15, 2'), ['2, 200', '15, 209'], 'any of several')
  assert.deepEqual(on('9'), [])
})

test('cell text shows a choice by label and a number with its places', () => {
  assert.equal(cellText(mode, 'lr'), 'Light rail')
  assert.equal(cellText({ ...speed, decimals: 2 }, 1234.5), '1,234.50')
  assert.equal(cellText(speed, null), '')
})

test('TSV keeps full precision and quotes what needs it', () => {
  const odd: Row[] = [{ id: 'a\tb', name: 'say "hi"\nthere', speed: 0.1 + 0.2, mode: 'bus' }]
  const text = toTSV(columns, odd)
  assert.equal(text, 'Name\tId\tSpeed\tMode\n"say ""hi""\nthere"\t"a\tb"\t0.30000000000000004\tbus')
  assert.deepEqual(parseTSV(text)[1], ['say "hi"\nthere', 'a\tb', '0.30000000000000004', 'bus'])
  assert.equal(toTSV([speed], [rows[0]!], false), '12.5')
})

test('HTML escapes its cells', () => {
  assert.equal(toHTML([name], [{ ...rows[0]!, name: '<b> & "x"' }]), '<table><tr><th>Name</th></tr><tr><td>&lt;b&gt; &amp; &quot;x&quot;</td></tr></table>')
})

test('CSV quotes, and stops text from running as a formula but leaves negative numbers', () => {
  const odd: Row[] = [
    { id: '=1+1', name: 'a,b', speed: -5, mode: '@x' },
    { id: '-5', name: '+2', speed: null, mode: 'say "hi"' },
  ]
  assert.equal(toCSV(columns, odd), 'Name,Id,Speed,Mode\r\n"a,b",\'=1+1,-5,\'@x\r\n\'+2,\'-5,,"say ""hi"""\r\n')
})

test('pasted text splits into cells, with Windows line breaks and empty cells', () => {
  assert.deepEqual(parseTSV('a\tb\r\nc\t\r\n'), [['a', 'b'], ['c', '']])
  assert.deepEqual(parseTSV('a\t'), [['a', '']])
  assert.deepEqual(parseTSV('a\n\nb'), [['a'], [''], ['b']])
  assert.deepEqual(parseTSV('"x\ty"\t"l1\r\nl2"'), [['x\ty', 'l1\r\nl2']])
  assert.deepEqual(parseTSV('12" pipe\t"open'), [['12" pipe', '"open']])
  assert.deepEqual(parseTSV(''), [])
})

test('each kind of column reads or refuses text', () => {
  assert.equal(readCell(name, ''), '')
  assert.equal(readCell(speed, '12'), 12)
  assert.equal(readCell(speed, ''), null)
  assert.equal(readCell(speed, '61'), undefined)
  assert.equal(readCell(speed, 'fast'), undefined)
  assert.equal(readCell(mode, 'light RAIL'), 'lr')
  assert.equal(readCell(mode, 'lr'), 'lr')
  assert.equal(readCell(mode, 'tram'), undefined)
  assert.equal(readCell(fixed, 'z'), undefined)
})

const paste = (text: string, row: number, column: number, selected: string[] = []) =>
  pasteChanges({ lines: parseTSV(text), columns, rows, rowId: (each) => each.id, at: { row, column }, selected }).map(
    (change) => `${change.row.id}.${change.column.id}=${change.value}`,
  )

test('a paste fills right and down, passing over what cannot be written', () => {
  assert.deepEqual(paste('X\tignored\t20\tLight rail\nY\tignored\t99\tBus', 0, 0), ['a.name=X', 'a.speed=20', 'a.mode=lr', 'b.name=Y', 'b.mode=bus'])
  assert.deepEqual(paste('Bus\textra\n Bus\nBus\nBus', 3, 3), [])
  assert.deepEqual(paste('Light rail\textra\nLight rail', 2, 3), ['d.mode=lr'])
})

test('a value that changes nothing is not written', () => {
  assert.deepEqual(paste('12.5', 0, 2), [])
})

test('one value fills every selected row', () => {
  assert.deepEqual(paste('40', 0, 2, ['b', 'd']), ['b.speed=40', 'd.speed=40'])
  assert.deepEqual(paste('40', 0, 2, ['b']), ['a.speed=40'])
})

test('a header line matching the labels is dropped', () => {
  assert.deepEqual(paste('Name\tId\tSpeed\nX\tz\t20', 0, 0), ['a.name=X', 'a.speed=20'])
  assert.deepEqual(paste('Speed\n20', 0, 2), ['a.speed=20'])
  assert.deepEqual(paste('Name', 0, 0), ['a.name=Name'])
})

test('only the rows near the view are drawn', () => {
  assert.deepEqual(visibleRange(0, 280, 28, 50_000), { start: 0, end: 15 })
  assert.deepEqual(visibleRange(2800, 280, 28, 50_000), { start: 95, end: 115 })
  assert.deepEqual(visibleRange(2800, 280, 28, 10), { start: 10, end: 10 })
  assert.deepEqual(visibleRange(0, 280, 28, 0), { start: 0, end: 0 })
})
