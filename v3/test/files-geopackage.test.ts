import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { openFiles } from '../src/data/openFile.ts'
import { columnsIn, isSqlite, openSqlite } from '../src/engines/files/sqlite.ts'

/** Made for the current app by test/fixtures/make-gpkg-fixture.py. */
const sample = new Uint8Array(readFileSync(new URL('../../test/fixtures/sample.gpkg', import.meta.url)))
/** SQLite's own writer: rows longer than a page, several pages, deleted rows, a column added later. See make-sqlite.py. */
const written = (name: string) => new Uint8Array(readFileSync(new URL(`fixtures/files/${name}`, import.meta.url)))
const open = (bytes: Uint8Array, name = 'city.gpkg') => openFiles({ files: [{ name, data: new Blob([bytes as BlobPart]) }] })

test('the columns of a table are read from how it was made', () => {
  const names = (sql: string) => columnsIn(sql).map(({ name, type, isKey }) => `${name}|${type}${isKey ? '|key' : ''}`)
  assert.deepEqual(names(`CREATE TABLE "a, b" (id INTEGER PRIMARY KEY, "it's ""new""" TEXT(20) DEFAULT 'a, b', [two words] BOOLEAN, plain, -- why, though
    big /* or, not */ DOUBLE PRECISION NOT NULL, CONSTRAINT own CHECK (big > (1 + 2)), UNIQUE (plain))`), ['id|INTEGER|key', 'it\'s "new"|TEXT(20)', 'two words|BOOLEAN', 'plain|', 'big|DOUBLE PRECISION'])
  assert.deepEqual(names('CREATE TABLE t (a INTEGER, b TEXT, CONSTRAINT k PRIMARY KEY (a, b))'), ['a|INTEGER|key', 'b|TEXT|key'])
})

test('every row of a database comes back as it was written', () => {
  const expected = JSON.parse(readFileSync(new URL('fixtures/files/rows.json', import.meta.url), 'utf8')) as Record<string, unknown[][]>
  for (const [name, rows] of Object.entries(expected)) {
    const found = [...openSqlite(written(name)).get('a table')!.rows()].map((values) => values.map((value) => (value instanceof Uint8Array ? [...value] : value)))
    assert.deepEqual(found, rows, name)
  }
})

test('a damaged database is not read, and does not hang', () => {
  assert.equal(isSqlite(sample.subarray(0, 100)), false)
  const name = Object.keys(JSON.parse(readFileSync(new URL('fixtures/files/rows.json', import.meta.url), 'utf8')) as object)[0]!
  const broken = written(name)
  // Each page of pages now lists itself as the last of them.
  for (let at = 0; at < broken.length; at += 512) if (broken[at] === 5) broken[at + 11] = at / 512 + 1
  assert.throws(() => [...openSqlite(broken).get('a table')!.rows()])
  assert.throws(() => [...openSqlite(written(name).subarray(0, 1536)).get('a table')!.rows()])
})

test('a GeoPackage opens as its layers, in the projection of each', async () => {
  const { sets, unread } = await open(sample)
  assert.deepEqual(sets.map(({ name, shapes, skipped }) => [name, shapes.map(({ geometry }) => geometry.type), skipped]), [
    ['pts_utm', ['point', 'point', 'point'], 0], ['lines_wgs', ['line', 'line'], 0], ['polys_utm', ['polygon', 'polygon'], 0], ['mixed_z', ['point', 'line'], 0], ['undef_ok', ['point'], 0],
  ])
  const at = sets[0]!.shapes[0]!.geometry
  assert.ok(at.type === 'point' && Math.abs(at.at[0] + 105) < 1e-6 && Math.abs(at.at[1] - 39.7499) < 1e-4)
  // Without its key, and with yes and no as such.
  assert.deepEqual(sets[0]!.shapes[0]!.fields, { name: 'center', flag: true, info: '{"a":1,"b":[2,3]}' })
  // Pictures are not listed, and neither is a table about the layers.
  assert.deepEqual(unread, [{ name: 'empty_geom', problem: 'empty' }, { name: 'weird_srs', problem: 'projection' }, { name: 'undef_bad', problem: 'projection' }])
})
