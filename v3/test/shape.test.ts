import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cutAt } from '../src/engines/cutLines.ts'
import { areaSqMi, placeInside } from '../src/engines/areas.ts'
import { lengthMi } from '../src/engines/paths.ts'
import { brokenLinks } from '../src/project/check.ts'
import { featureLook } from '../src/project/looks.ts'
import { addPointAt, fillLeg, handlesOf, insertHandle, legNear, legsOf, mergePaths, mergePolygons, movedBy, moveHandle, nearestOn, removeHandle, savedAs, setFollows, splitPath, type Shape } from '../src/project/shape.ts'
import type { Feature, LineFeature, LngLat, PolygonFeature, RouteFeature } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const at = (index: number, part = 0, ring = 0) => ({ part, ring, index })
const line = (path: LngLat[], id = 'line'): LineFeature => ({ type: 'line', id, name: id, path })
/** Three legs: 0-2 on streets, 2-3 straight, 3-5 on streets. */
const route = (): RouteFeature => ({ type: 'route', id: 'route', name: 'Route', path: [[0, 0], [0, 1], [0, 2], [1, 2], [1, 3], [1, 4]], waypoints: [0, 2, 3, 5], straight: [1] })
const square = (x: number, y: number, id = 'square', size = 2): PolygonFeature => ({ type: 'polygon', id, name: id, parts: [[[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]]] })
/** Sound by the same check that opened files go through. */
const isSound = (feature: Feature) => {
  const project = sampleProject()
  assert.deepEqual(brokenLinks({ ...project, features: { ...project.features, [feature.id]: feature }, order: [...project.order, feature.id] }), [])
}

test('moving a line point, and a closed line stays closed', () => {
  assert.deepEqual((moveHandle(line([[0, 0], [1, 0]]), at(1), [2, 2]) as LineFeature).path, [[0, 0], [2, 2]])
  const loop = line([[0, 0], [1, 0], [1, 1], [0, 0]])
  assert.equal(handlesOf(loop).length, 3)
  assert.deepEqual((moveHandle(loop, at(0), [9, 9]) as LineFeature).path, [[9, 9], [1, 0], [1, 1], [9, 9]])
})

test('moving a route waypoint straightens the legs beside it and asks for the ones on streets', () => {
  const moved = moveHandle(route(), at(1), [5, 5]) as RouteFeature
  assert.deepEqual(moved.path, [[0, 0], [5, 5], [1, 2], [1, 3], [1, 4]])
  assert.deepEqual([moved.waypoints, moved.straight, moved.pending], [[0, 1, 2, 4], [1], [0]])
  isSound(moved)
})

test('a street answer moves nearby ends onto the street and keeps far ones', () => {
  const waiting = (...pending: number[]): RouteFeature => ({ ...route(), pending })
  const near: LngLat = [0.0001, 0]
  const answered = fillLeg(waiting(0), [[0, 0], [0, 2]], [near, [0, 1.5], [0, 2]])!
  assert.deepEqual([answered.path.slice(0, 3), answered.pending], [[near, [0, 1.5], [0, 2]], undefined])
  const far = fillLeg(waiting(0), [[0, 0], [0, 2]], [[0.5, 0], [0, 2]])!
  assert.deepEqual(far.path.slice(0, 3), [[0, 0], [0.5, 0], [0, 2]])
  const middle = fillLeg(waiting(2), [[1, 2], [1, 4]], [[1.0001, 2], [1, 4]])!
  assert.deepEqual(middle.path, [[0, 0], [0, 1], [0, 2], [1.0001, 2], [1, 4]])
  for (const feature of [answered, far, middle]) isSound(feature)
})

test('an answer for where a point was before does not move it back', () => {
  const first = moveHandle(route(), at(1), [0.0001, 2]) as RouteFeature
  const second = moveHandle(first, at(1), [0.0002, 2]) as RouteFeature
  assert.equal(fillLeg(second, [[0, 0], [0.0001, 2]], [[0, 0], [0.0001, 2]]), null)
  // No way there leaves the leg straight.
  assert.equal(fillLeg(second, [[0, 0], [0.0002, 2]], null)!.pending, undefined)
})

test('a route that crosses itself keeps its legs apart', () => {
  const crossing: RouteFeature = { type: 'route', id: 'x', name: 'x', path: [[0, 0], [1, 1], [2, 2], [2, 0], [1, 1], [0, 2]], waypoints: [0, 4, 5] }
  assert.deepEqual(legsOf(crossing).map(({ path }) => path.length), [5, 2])
})

test('a line is a route feature when any of it follows streets, and a line feature when none does', () => {
  const legs = [{ path: [[0, 0], [1, 0]] as LngLat[], kind: 'straight' as const }, { path: [[1, 0], [1, 1]] as LngLat[], kind: 'straight' as const }]
  assert.deepEqual(savedAs(legs), { type: 'line', path: [[0, 0], [1, 0], [1, 1]] })
  assert.deepEqual(savedAs([legs[0]!, { ...legs[1]!, kind: 'pending' }]), { type: 'route', path: [[0, 0], [1, 0], [1, 1]], waypoints: [0, 1, 2], straight: [0], pending: [1] })
})

test('one stretch of a line is sent along streets, and back', () => {
  const plain = { ...line([[0, 0], [1, 0], [2, 0]]), look: { color: '#123456' }, notes: 'Kept' }
  assert.deepEqual(featureLook(setFollows(line(plain.path), 1, true)), featureLook(line(plain.path)))
  assert.deepEqual(legNear(plain, [1.4, 0.1]), { leg: 1, follows: false })
  const asked = setFollows(plain, 1, true) as RouteFeature
  assert.deepEqual(asked, { type: 'route', id: 'line', name: 'line', look: plain.look, notes: 'Kept', path: plain.path, waypoints: [0, 1, 2], straight: [0], pending: [1] })
  const followed = fillLeg(asked, [[1, 0], [2, 0]], [[1, 0], [1.5, 0.5], [2, 0]])!
  assert.deepEqual([legNear(followed, [0.5, 0]), legNear(followed, [1.8, 0.2])], [{ leg: 0, follows: false }, { leg: 1, follows: true }])
  isSound(followed)
  assert.deepEqual(setFollows(followed, 1, false), plain)

  assert.deepEqual(legNear(route(), [0.5, 2]), { leg: 1, follows: false })
  const straight = setFollows(route(), 0, false) as RouteFeature
  assert.deepEqual([straight.path, straight.waypoints, straight.straight], [[[0, 0], [0, 2], [1, 2], [1, 3], [1, 4]], [0, 1, 2, 4], [0, 1]])
  isSound(straight)
})

test('a loop along streets stays closed', () => {
  const loop: RouteFeature = { type: 'route', id: 'loop', name: 'Loop', path: [[0, 0], [0, 1], [0, 2], [2, 2], [2, 0], [0, 0]], waypoints: [0, 2, 3, 4, 5], straight: [1] }
  assert.equal(handlesOf(loop).length, 4)
  const moved = moveHandle(loop, at(0), [9, 9]) as RouteFeature
  assert.deepEqual([moved.path[0], moved.path.at(-1), moved.pending], [[9, 9], [9, 9], [0, 3]])
  // The streets' answer for either leg moves the point they share.
  const answered = fillLeg(moved, [[2, 0], [9, 9]], [[2, 0], [9, 9.0001]])!
  assert.deepEqual([answered.path[0], answered.path.at(-1), answered.pending], [[9, 9.0001], [9, 9.0001], [0]])
  const first = removeHandle(loop, at(0)) as RouteFeature
  assert.deepEqual([first.path, first.straight, first.pending], [[[0, 2], [2, 2], [2, 0], [0, 2]], [0], [2]])
  // Three points left: one less opens it.
  const open = removeHandle(first, at(0)) as RouteFeature
  assert.deepEqual([open.path, open.waypoints], [[[2, 2], [2, 0]], [0, 1]])
  for (const feature of [moved, answered, first, open]) isSound(feature)
})

test('adding a point', () => {
  assert.deepEqual((insertHandle(line([[0, 0], [2, 0]]), { part: 0, ring: 0, segIndex: 0 }, [1, 1]).feature as LineFeature).path, [[0, 0], [1, 1], [2, 0]])
  const added = insertHandle(square(0, 0), { part: 0, ring: 0, segIndex: 3 }, [-1, 1])
  assert.deepEqual(added.handle, at(4))
  assert.deepEqual((added.feature as PolygonFeature).parts[0]![0], [[0, 0], [2, 0], [2, 2], [0, 2], [-1, 1], [0, 0]])
  const inRoute = insertHandle(route(), { part: 0, ring: 0, segIndex: 4 }, [3, 3])
  assert.deepEqual([(inRoute.feature as RouteFeature).waypoints, (inRoute.feature as RouteFeature).pending, inRoute.handle], [[0, 2, 3, 4, 5], [2, 3], at(3)])
  const inStraight = insertHandle(route(), { part: 0, ring: 0, segIndex: 2 }, [3, 3])
  assert.deepEqual([(inStraight.feature as RouteFeature).straight, (inStraight.feature as RouteFeature).pending], [[1, 2], undefined])
  for (const { feature } of [added, inRoute, inStraight]) isSound(feature)
})

test('removing a point, down to the fewest a drawing can have', () => {
  assert.equal(removeHandle(line([[0, 0], [1, 1]]), at(0)), null)
  const middle = removeHandle(route(), at(1)) as RouteFeature
  assert.deepEqual([middle.waypoints, middle.pending], [[0, 1, 3], [0]])
  const first = removeHandle(route(), at(0)) as RouteFeature
  assert.deepEqual([first.path[0], first.waypoints, first.straight], [[0, 2], [0, 1, 3], [0]])
  const last = removeHandle(route(), at(3)) as RouteFeature
  assert.deepEqual([last.path.at(-1), last.waypoints, last.straight], [[1, 2], [0, 2, 3], [1]])
  const triangle: PolygonFeature = { ...square(0, 0), parts: [[[[0, 0], [2, 0], [1, 1], [0, 0]]]] }
  assert.equal(removeHandle(triangle, at(0)), null)
  assert.equal((removeHandle({ ...triangle, parts: [...triangle.parts, ...square(5, 5).parts] }, at(0)) as PolygonFeature).parts.length, 1)
  const loop = removeHandle(line([[0, 0], [1, 0], [1, 1], [0, 0]]), at(0)) as LineFeature
  assert.deepEqual(loop.path, [[1, 0], [1, 1]])
  for (const feature of [middle, first, last] as Shape[]) isSound(feature)
})

test('merging lines goes end to end from the first one’s look', () => {
  const merged = mergePaths([{ ...line([[0, 0], [1, 0]], 'a'), look: { color: '#123456' } }, line([[2, 0], [1, 0]], 'b')])
  assert.deepEqual((merged as LineFeature).path, [[0, 0], [1, 0], [2, 0]])
  assert.equal(merged.id, 'a')
  assert.equal(merged.look?.color, '#123456')
})

test('merging routes keeps their waypoints and asks for streets across a gap', () => {
  const next: RouteFeature = { ...route(), id: 'next', path: [[2, 4], [3, 4], [4, 4]], waypoints: [0, 2], straight: undefined }
  const merged = mergePaths([route(), next]) as RouteFeature
  assert.deepEqual([merged.waypoints, merged.straight, merged.pending], [[0, 2, 3, 5, 6, 8], [1], [3]])
  isSound(merged)
  const withLine = mergePaths([route(), line([[1, 4], [2, 5], [3, 4]])]) as RouteFeature
  assert.deepEqual([withLine.straight, withLine.pending], [[1, 3, 4], undefined])
  isSound(withLine)
})

test('merging takes the streets along, whichever line comes first', () => {
  const merged = mergePaths([line([[3, 4], [1, 4]], 'a'), route()]) as RouteFeature
  assert.deepEqual([merged.id, merged.type, merged.straight], ['a', 'route', [0, 2]])
  isSound(merged)
  // Between lines that go straight, a gap does too.
  assert.deepEqual(mergePaths([line([[0, 0], [1, 0]], 'a'), line([[2, 0], [3, 0]], 'b')]), line([[0, 0], [1, 0], [2, 0], [3, 0]], 'a'))
})

test('merging polygons joins what overlaps and keeps separate areas', () => {
  const overlapping = mergePolygons([square(0, 0), square(1, 1)])
  assert.equal(overlapping.parts.length, 1)
  assert.equal(overlapping.parts[0]![0]!.length, 9)
  assert.equal(mergePolygons([square(0, 0), square(5, 5)]).parts.length, 2)
  isSound(overlapping)
})

test('splitting, then merging, gives the drawing back', () => {
  const whole = route()
  for (const cut of [{ segIndex: 0, t: 0.5 }, { segIndex: 2, t: 0.25 }, { segIndex: 4, t: 0.5 }, { segIndex: 1, t: 1 }, { segIndex: 0, t: 1 }, { segIndex: 3, t: 0 }]) {
    const pieces = splitPath(whole, cut, 'tail')!
    for (const piece of pieces) isSound(piece)
    assert.ok(Math.abs(lengthMi(pieces[0].path) + lengthMi(pieces[1].path) - lengthMi(whole.path)) < 0.05)
    const back = mergePaths(pieces) as RouteFeature
    assert.deepEqual([back.path[0], back.path.at(-1)], [whole.path[0], whole.path.at(-1)])
    assert.deepEqual(pieces.map(({ path }) => path.length), cutAt(whole.path, [cut]).map((path) => path.length))
  }
  assert.equal(splitPath(whole, { segIndex: 0, t: 0 }, 'tail'), null)
  assert.equal(splitPath(whole, { segIndex: 4, t: 1 }, 'tail'), null)
  const [head, tail] = splitPath(whole, { segIndex: 2, t: 0.5 }, 'tail') as [RouteFeature, RouteFeature]
  assert.deepEqual([head.waypoints, head.straight, tail.waypoints, tail.straight], [[0, 2, 3], [1], [0, 1, 3], [0]])
  assert.deepEqual(nearestOn(whole.path, [0.5, 2.1]).segIndex, 2)
})

test('all of a polygon moves, and a point added on its border does not change it', () => {
  const ring: LngLat[] = [[-105, 40], [-104.9, 40], [-104.9, 40.1], [-105, 40.1], [-105, 40]]
  const square = { type: 'polygon', id: 'a', name: 'A', parts: [[ring]] } as PolygonFeature
  const moved = movedBy(square, [-105, 40], [-100, 45])
  assert.deepEqual(moved.parts[0]![0]![0], [-100, 45])
  // As large as it was.
  assert.ok(Math.abs(areaSqMi(moved.parts) / areaSqMi(square.parts) - 1) < 0.003)
  const { feature, handle } = addPointAt(square, [-104.95, 40.001])
  assert.deepEqual([(feature as PolygonFeature).parts[0]![0]!.length, handle], [6, { part: 0, ring: 0, index: 1 }])
  assert.ok(Math.abs(areaSqMi((feature as PolygonFeature).parts) - areaSqMi(square.parts)) < 1e-6)
  assert.deepEqual(placeInside([[ring]])!.map((one) => Number(one.toFixed(3))), [-104.95, 40.05])
  // In a U, not in its gap.
  const [lng] = placeInside([[[[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]]]])!
  assert.ok(lng! < 1 || lng! > 2)
})
