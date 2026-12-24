import { test } from 'node:test'
import assert from 'node:assert/strict'
import { areaColumns, comparisonRow } from '../src/ui/table/areaComparison.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'

test('Area export keeps row order, quotes names and distinguishes zero from missing data', () => {
  const one = comparisonRow('1', 'City, west', 2, {
    residents: { value: 100, years: [2020], areas: 1 },
    jobs: { value: 0, years: [2020], areas: 1, problem: 'partial' },
  })
  const two = comparisonRow('2', '=County', 0, null)
  assert.equal(toCSV(areaColumns, [two, one]).split('\r\n').slice(1).join('\n'),
    "'=County,\"Residents unavailable, Jobs unavailable\",0,,,,\n\"City, west\",Jobs incomplete,2,100,0,50,0\n")
})

test('Zero area has no density and pending rows are marked', () => {
  const zero = { value: 0, years: [2022], areas: 1 }
  assert.equal(comparisonRow('1', 'A', 0, { residents: zero, jobs: zero }).jobDensity, null)
  assert.equal(comparisonRow('2', 'B', 1, undefined).status, 'Loading…')
})
