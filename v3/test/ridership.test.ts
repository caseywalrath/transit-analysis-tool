import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changed, exactly, fromPeers, isLarge, peersOf, together, type Counted, type RouteOnWeekday } from '../src/engines/ridership.ts'

const usual: RouteOnWeekday = { trips: 40, pace: 5, near: 10_000, demand: 20, isLoop: false, isRail: false }
const tens = (range: { low: number; middle: number; high: number } | null) => range && Object.fromEntries(Object.entries(range).map(([key, value]) => [key, Math.round(value / 10) * 10]))
const near = (a: number, b: number, off = 1e-9) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`)

// The examples of docs/methods/ridership.md.
test('riders follow trips, less than one for one', () => {
  assert.deepEqual(tens(changed(1000, usual, { ...usual, trips: 60 })), { low: 1130, middle: 1300, high: 1500 })
  assert.deepEqual(tens(changed(1000, usual, { ...usual, trips: 30 })), { low: 750, middle: 830, high: 920 })
  assert.deepEqual(changed(1000, usual, usual), exactly(1000))
  assert.equal(changed(1000, { ...usual, trips: 0 }, usual), null)
})
test('a slower ride and fewer people nearby take riders away, and both ends of the range allow for each', () => {
  // A mile takes a quarter longer: 1.25 ^ -0.6, -0.4 and -0.2.
  const slower = changed(1000, usual, { ...usual, pace: 6.25 })!
  near(slower.low, 1000 * 1.25 ** -0.6)
  near(slower.middle, 1000 * 1.25 ** -0.4)
  near(slower.high, 1000 * 1.25 ** -0.2)
  // Half as many again on more trips, but in front of a fifth fewer people.
  const mixed = changed(1000, usual, { ...usual, trips: 60, near: 8000 })!
  near(mixed.low, 1000 * 1.5 ** 0.3 * 0.8)
  near(mixed.middle, 1000 * 1.2 ** 0.65)
  near(mixed.high, 1000 * 1.5 * 0.8 ** 0.3)
  // What is not known changes nothing.
  assert.deepEqual(changed(1000, { ...usual, pace: null, near: 0 }, usual), exactly(1000))
  assert.deepEqual(changed(1000, usual, { ...usual, pace: null }), exactly(1000))
})
test('a change is large beyond half or twice the trips', () => {
  assert.deepEqual([[40, 80], [40, 81], [40, 20], [40, 19], [40, 0]].map(([before, after]) => isLarge(before!, after!)), [false, true, false, true, false])
})

const counted = (key: string, more: Partial<Counted>): Counted => ({ ...usual, key, riders: 1000, hours: 40, ...more })
test('the peers are the closest in demand and trips together, of the same kind', () => {
  const all = [10, 14, 18, 22, 26, 30, 34, 38, 42, 80].map((demand, i) => counted(String(i), { demand, riders: 1000 + i }))
  const found = peersOf(usual, [...all, counted('rail', { isRail: true, demand: 20 }), counted('loop', { isLoop: true, demand: 20 }), counted('idle', { trips: 0, hours: 0, demand: 20 })])!
  // Ratios to 20: 22 and 18 are the closest, and 10 is as far as 40.
  assert.deepEqual(found.peers.map(({ key }) => key), ['3', '2', '4', '1', '5', '6', '7', '0'])
  assert.deepEqual([found.isMixed, found.isFar], [false, false])
  // One that is left out makes room for the next.
  assert.deepEqual(peersOf(usual, all.filter(({ key }) => key !== '3'))!.peers.map(({ key }) => key), ['2', '4', '1', '5', '6', '7', '0', '8'])
})
test('says when the peers are not like it, or too few', () => {
  const two = [counted('a', {}), counted('b', { demand: 25 })]
  assert.equal(peersOf(usual, two), null)
  const loops = [counted('l1', { isLoop: true }), counted('l2', { isLoop: true, demand: 22 })]
  assert.deepEqual([peersOf(usual, [...two, ...loops])!.isMixed, peersOf({ ...usual, isLoop: true }, [...two, ...loops])!.isMixed], [true, true])
  assert.equal(peersOf(usual, [...two, counted('c', { trips: 30 })])!.isMixed, false)
  // Two are close and the third has more than twice the trips.
  assert.deepEqual([81, 79].map((trips) => peersOf(usual, [...two, counted('c', { trips })])!.isFar), [true, false])
})
test('a new transit route carries what its peers do in an hour, and fewer of them say less', () => {
  const all = [30, 20, 25, 45, 40, 35, 50, 28].map((each, i) => counted(String(i), { riders: each * 40 }))
  // At least from half to twice the middle, and all the way to a peer that is further off.
  assert.deepEqual(fromPeers(all, 10), { low: 162.5, middle: 325, high: 650 })
  const [quiet, busy] = [fromPeers([counted('quiet', { riders: 5 * 40 }), ...all.slice(1)], 10), fromPeers([...all.slice(0, 7), counted('busy', { riders: 90 * 40 })], 10)]
  assert.deepEqual([quiet.low, quiet.high, busy.high], [50, 2 * quiet.middle, 900])
  const wide = [10, 25, 60].map((each, i) => counted(String(i), { riders: each * 40 }))
  const three = fromPeers(wide, 10)
  near(three.low, 100 / 1.4)
  near(three.middle, 250)
  near(three.high, 600 * 1.4)
})
test('several together are surer than each, but not than what they have in common', () => {
  const [own, shared] = [{ low: 90, middle: 100, high: 120 }, { low: 95, middle: 100, high: 110 }]
  assert.deepEqual(together([{ own, shared }, { own: exactly(500) }]), { low: 590, middle: 600, high: 620 })
  const many = together(Array.from({ length: 100 }, () => ({ own, shared })))
  // Alone they would be off by 100 and 200.
  assert.deepEqual(many, { low: 9500, middle: 10_000, high: 11_000 })
  const four = together(Array.from({ length: 4 }, () => ({ own })))
  assert.deepEqual(four, { low: 380, middle: 400, high: 440 })
})
