import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shadeBy, shownResult } from '../src/analyses/looks.ts'
import { farOf, spacingOf, transfersOf } from '../src/analyses/stopShades.ts'
import { distFt } from '../src/engines/paths.ts'
import { transfersAt } from '../src/engines/transfers.ts'
import type { LngLat, StopsResult } from '../src/project/types.ts'

test('transfers are the other transit routes at a stop or within the distance', () => {
  const at = (lng: number, lat = 40): LngLat => [lng, lat]
  const places = [{ at: at(-105), routes: ['1', '2'] }, { at: at(-104.999), routes: ['3'] }, { at: at(-104.9), routes: ['1'] }, { at: at(-104.9, 40.0036), routes: ['1', '4'] }]
  assert.ok(distFt(places[0]!.at, places[1]!.at) < 300 && distFt(places[2]!.at, places[3]!.at) > 1300 && distFt(places[2]!.at, places[3]!.at) < 1320)
  assert.deepEqual(transfersAt(places, 1320), [2, 2, 1, 1])
  assert.deepEqual(transfersAt(places, 100), [1, 0, 0, 1])
  assert.deepEqual(transfersAt([], 100), [])
})
test('transfers agree with looking at every pair', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const places = Array.from({ length: 300 }, (): { at: LngLat; routes: string[] } => ({ at: [-105 + random() * 0.05, 47 + random() * 0.05], routes: [String(Math.floor(random() * 40))] }))
  const plain = places.map((one) => new Set(places.filter((other) => distFt(one.at, other.at) <= 1320).flatMap(({ routes }) => routes)).size - 1)
  assert.deepEqual(transfersAt(places, 1320), plain)
})
test('spacing and transfers have classes that the map shows', () => {
  const limits = { closeFt: 600 }
  assert.deepEqual([599, 600, 1320, 1321, null].map((next) => spacingOf(next, limits)), [0, 1, 1, 2, null])
  assert.equal(farOf({ closeFt: 2000 }), 2000)
  assert.deepEqual([0, 1, 3, 4, 12, undefined].map(transfersOf), [0, 1, 2, 3, 4, null])
  const stop = (key: string, next: number | null, transfers: number) => ({ key, at: [-105, 40] as LngLat, routes: [], trips: 10, every: 15, next, transfers })
  const result = { id: 's', name: '', kind: 'stops', inputsHash: '', inputs: { routes: 'all', closeFt: 600 }, output: { stops: [stop('a', 300, 0), stop('b', 2000, 5)], spacing: 300, waits: null } } as unknown as StopsResult
  const by = (shade: string) => { const own = structuredClone(result); shadeBy(own, shade); const { unit, classes, dots } = shownResult(own); return [unit, classes.length, dots.map(({ at }) => at)] }
  assert.deepEqual(by('spacing'), ['Next stop', 3, [0, 2]])
  assert.deepEqual(by('transfers'), ['Other transit routes nearby', 5, [0, 3]])
  assert.equal(by('trips')[0], 'Trips per day')
})
