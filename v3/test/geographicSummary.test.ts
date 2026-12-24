import assert from 'node:assert/strict'
import test from 'node:test'
import { accessDistribution, mappedAcres } from '../src/project/geography.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { sampleProject } from './fixtures/sample.ts'
import type { Times, TimesResult } from '../src/project/types.ts'

const rows = [
  { id: 91, residents: 10, value: 12 },
  { id: 7, residents: 65, value: 35 },
  { id: 40, residents: 25, value: null },
  { id: 12, residents: 0, value: 1 },
]

test('Travel thresholds weight residents, keep unreachable origins and preserve map row order', () => {
  assert.deepEqual(accessDistribution(rows, false), { residents: 100, bestTenth: 12, median: 35, nineTenths: null })
  assert.deepEqual(rows.map(row => row.id), [91, 7, 40, 12])
  assert.deepEqual(accessDistribution([], true), { residents: 0, bestTenth: null, median: null, nineTenths: null })
})

test('Job access ranks higher counts first and keeps zero jobs distinct from missing data', () => {
  assert.deepEqual(accessDistribution(rows.map(row => ({ ...row, value: row.value ?? 0 })), true),
    { residents: 100, bestTenth: 35, median: 35, nineTenths: 0 })
})

test('Acreage respects selected IDs, baseline-only polygons and nondefault cell size', () => {
  const output: Times = { pairs: [], grid: [0, 0], counts: null, hexagons: rows, cellAcres: 96 }
  assert.equal(mappedAcres(output, rows.slice(0, 2)), 192)
  const zone = (acres: number) => ({ name: 'Zone', parts: [], acres })
  const compared = { ...output, areas: { 7: zone(43), 40: zone(88) }, before: { ...output, areas: { 91: zone(12) } } }
  assert.equal(mappedAcres(compared, rows.slice(0, 2)), 55)
})

test('Travel Times CSV keeps polygon names and acres for one or two networks', () => {
  const output: Times = {
    pairs: [], grid: [0, 0], counts: null, hexagons: rows.slice(0, 1),
    areas: { 91: { name: 'Central district', parts: [], acres: 42.25 } },
  }
  for (const answer of [output, { ...output, before: output }]) {
    const result: TimesResult = {
      kind: 'times', id: 'a', name: 'Times', inputsHash: 'a', output: answer,
      inputs: { measure: 'jobs', minutes: 45, ids: [], transit: { routes: 'all', from: 420, to: 480 } },
    }
    const table = resultTables(sampleProject(), result)[0]!
    assert.equal(table.label, 'Areas')
    assert.deepEqual(table.more, [])
    assert.match(toCSV(table.columns, table.rows), /Central district,42\.25,/)
  }
})
