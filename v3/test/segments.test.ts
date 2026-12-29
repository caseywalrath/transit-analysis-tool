// Transit routes in stretches: where they are cut, what is joined, and what runs on each.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SUPPORTED } from '../src/engines/demand.ts'
import { distFt, type LngLat } from '../src/engines/paths.ts'
import { everyOn, nearestOn, partsOf, PIECE_FT, placesOn, stretchesOf, timeOn, type Piece, type RunOn } from '../src/engines/segments.ts'

const when = { parts: [0], hours: { from: 600, to: 720 } }
/** One piece of so many miles, with residents and jobs per acre, half of them jobs. */
const piecesOf = (all: readonly (readonly [miles: number, people: number])[]): Piece[] => {
  let at = 0
  return all.map(([miles, people]) => { const from = at; at += miles * 5280; return { from, to: at, residents: people * 100, jobs: people * 50, acres: 100 } })
}
const said = (pieces: readonly Piece[], least: number) => stretchesOf(pieces, SUPPORTED, least * 5280).map(({ from, to, supports }) => [Math.round((to - from) / 528) / 10, supports])

test('a path is cut at the first stop after each half mile, without a short piece at the end', () => {
  const cutsOf = (...asked: Parameters<typeof partsOf>) => partsOf(...asked).map(({ to }) => to)
  assert.deepEqual(cutsOf([0, 1000, 2700, 3000, 5400, 8000, 9000], 9000), [2700, 5400, 9000])
  assert.deepEqual(cutsOf([], 9000), [9000])
  assert.deepEqual(cutsOf([PIECE_FT], PIECE_FT * 1.4), [PIECE_FT * 1.4])
})
test('a long way without stops is a stretch of its own, which supports nothing and joins nothing', () => {
  assert.deepEqual(partsOf([0, 3000, 30000, 33000], 33000, 1320), [{ from: 0, to: 3000 }, { from: 3000, to: 4320 }, { from: 4320, to: 28680, isGap: true }, { from: 28680, to: 33000 }])
  const pieces = piecesOf([[0.5, 13], [10, 0], [0.5, 13], [0.5, 7]]).map((one, i) => (i === 1 ? { ...one, isGap: true as const } : one))
  assert.deepEqual(said(pieces, 1), [[0.5, 0], [10, null], [1, 1]])
})
test('neighbors that support the same are one stretch, and a short one joins the neighbor most like it', () => {
  assert.deepEqual(said(piecesOf([[0.5, 13], [0.5, 14], [0.5, 4], [1, 3.5]]), 1), [[1, 0], [1.5, 2]])
  // Half a mile of Medium, between High and Very low: with the first it is Medium.
  assert.deepEqual(said(piecesOf([[1, 13], [0.5, 7], [2, 0]]), 1), [[1.5, 1], [2, 3]])
  assert.deepEqual(said(piecesOf([[1, 13], [0.5, 7], [2, 0]]), 0.5), [[1, 0], [0.5, 1], [2, 3]])
  assert.deepEqual(said(piecesOf([[0.5, 7]]), 1), [[0.5, 1]])
})
test('stretches keep every person, job and acre of the pieces', () => {
  const pieces = piecesOf([[0.5, 13], [0.6, 2], [0.5, 7], [0.7, 0], [1.2, 5], [0.5, 12]])
  const found = stretchesOf(pieces, SUPPORTED, 5280)
  for (const key of ['residents', 'jobs', 'acres'] as const) assert.equal(found.reduce((sum, one) => sum + one[key], 0), pieces.reduce((sum, one) => sum + one[key], 0))
  assert.deepEqual([found[0]!.from, found.at(-1)!.to], [0, pieces.at(-1)!.to])
  found.slice(1).forEach(({ from }, i) => assert.equal(from, found[i]!.to))
})

const at = (x: number, y = 0): LngLat => [-104 + x / 100, 39 + y / 100]
test('stops are placed in the order that a trip makes them, either way along the path', () => {
  // Out along a street and back along the same one, then on.
  const path = [at(0), at(4), at(4.02), at(0, 0.02), at(0, 4)]
  const out = placesOn(path, [at(1), at(3), at(2, 0.01), at(0, 3)])
  assert.ok(out.every((place, i) => place !== null && (!i || place > out[i - 1]!)), String(out))
  const back = placesOn(path, [at(0, 3), at(2, 0.01), at(3), at(1)])
  assert.ok(back.every((place, i) => place !== null && (!i || place < back[i - 1]!)), String(back))
  assert.deepEqual(placesOn(path, [at(1), at(1, -3)]).map((place) => place === null), [false, true])
  const near = nearestOn(path)(at(1, -0.1))
  assert.ok(Math.abs(near.along - distFt(at(0), at(1))) < 5 && Math.abs(near.away - distFt(at(1), at(1, -0.1))) < 5)
})

const run = (way: string, starts: number[], places: (number | null)[], after: number[]): RunOn => ({ way, starts, trips: starts.length, places, after })
test('the frequency of a stretch is that of every trip that rides at least half of it', () => {
  const hourly = [600, 660]
  const full = run('0', hourly, [0, 5000, 10000], [0, 20, 40])
  // It starts halfway, so that its trips are between those of the whole route there.
  const short = run('0', [650, 710], [5000, 10000], [0, 20])
  assert.equal(everyOn([full], { from: 0, to: 5000 }, when), 60)
  assert.equal(everyOn([full, short], { from: 0, to: 5000 }, when), 60)
  assert.equal(everyOn([full, short], { from: 5000, to: 10000 }, when), 30)
  assert.equal(everyOn([full, short], { from: 4000, to: 6500 }, when), 30)
  assert.equal(everyOn([full, run('1', [600, 630, 660, 690], [10000, 0], [0, 40])], { from: 0, to: 5000 }, when), 45)
  assert.equal(everyOn([], { from: 0, to: 5000 }, when), null)
})
test('the hours of a route are shared by the time that its trips spend on each stretch', () => {
  const halves = [{ from: 0, to: 5000 }, { from: 5000, to: 10000 }]
  assert.deepEqual(timeOn([run('0', [600], [0, 5000, 10000], [0, 30, 40])], halves), [0.75, 0.25])
  // One of two trips ends halfway, and another way leaves the path.
  assert.deepEqual(timeOn([run('0', [600], [0, 10000], [0, 40]), run('0', [630], [0, 5000], [0, 20])], halves).map((one) => Math.round(one * 100)), [67, 33])
  assert.deepEqual(timeOn([run('0', [600], [0, 5000, null], [0, 20, 40])], halves), [0.5, 0])
  assert.deepEqual(timeOn([], halves), [0, 0])
})
