// Bends, right angles and regular shapes.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arc, bendTo, cutBend, directionOf, figure, joinBends, QUARTER, smoothBend, square, squareWith } from '../src/engines/arcs.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { distMi, lengthMi, type LngLat } from '../src/engines/paths.ts'
import { bendsFor, cutMiddle, figureOf, handlesOf, mergePolygons, middlesOf, moveHandle, removeHandle, reversedPath, setBend, setFollows, sideNear, splitPath } from '../src/project/shape.ts'
import { brokenLinks } from '../src/project/check.ts'
import { makeTransitRoute, splitTransitRoute, stopsOf } from '../src/project/transit.ts'
import type { Feature, LineFeature, PolygonFeature, RouteFeature } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const DENVER: LngLat = [-105, 39.7]
/** A place some miles east and north of there. */
const to = (east: number, north: number): LngLat => [DENVER[0] + east / (69.0932 * Math.cos((DENVER[1] * Math.PI) / 180)), DENVER[1] + north / 69.0932]
const near = (value: number, wanted: number, within = 0.002) => assert.ok(Math.abs(value - wanted) <= within, `${value} is not ${wanted}`)
const isAt = (at: LngLat, east: number, north: number) => assert.ok(distMi(at, to(east, north)) < 0.002, `${at} is not ${east}, ${north}`)
const isSound = (feature: Feature) => {
  const project = sampleProject()
  assert.deepEqual(brokenLinks({ ...project, features: { ...project.features, [feature.id]: feature }, order: [...project.order, feature.id] }), [])
}
const line = (path: LngLat[]): LineFeature => ({ type: 'line', id: 'line', name: 'Line', path })
const polygon = (path: LngLat[]): PolygonFeature => ({ type: 'polygon', id: 'shape', name: 'Shape', parts: [[path]] })

test('a bend is part of a circle, to the left, that keeps its ends', () => {
  const [a, b] = [to(-1, 0), to(1, 0)]
  const half = arc(a, b, 1)
  assert.deepEqual([half[0], half.at(-1)], [a, b])
  near(lengthMi(half), Math.PI, 0.004)
  isAt(half[(half.length - 1) / 2]!, 0, 1)
  for (const at of half) near(distMi(at, DENVER), 1)
  isAt(arc(a, b, -0.25)[(arc(a, b, -0.25).length - 1) / 2]!, 0, -0.25)
  assert.deepEqual(arc(a, b, 0), [a, b])
  near(bendTo(a, b, to(0.3, -0.25)), -0.25)
  assert.equal(bendTo(a, b, to(0, 5)), 1, 'half a circle at most')
})

test('cutting a bend and joining it again gives the same one', () => {
  const [first, second] = cutBend(0.6, 0.3)
  assert.ok(first < second)
  near(joinBends(first, second), 0.6, 1e-9)
  assert.equal(joinBends(1, 1), 1)
})

test('a smooth bend leaves in the direction the line came in', () => {
  // East, then to a place north-east: a quarter turn to the left, which lies to the right of the straight way there.
  const bend = smoothBend(to(-1, 0), to(0, 0), to(1, 1))!
  near(bend, -QUARTER, 1e-3)
  near(directionOf(to(0, 0), arc(to(0, 0), to(1, 1), bend)[1]!), 0, 0.06)
  assert.equal(smoothBend(to(-1, 0), to(0, 0), to(-1, 0.1)), null)
})

test('right angles are square to the line before, whichever way it runs', () => {
  const side = directionOf(to(0, 0), to(1, 1))
  isAt(square(to(1, 1), to(0.1, 2.2), side), -0.05, 2.05)
  isAt(square(to(1, 1), to(2, 2.2), side), 2.1, 2.1)
  isAt(squareWith(to(2, 1), to(0.2, 1), to(0, 0), 0)!, 0, 1)
  assert.equal(squareWith(to(2, 1), to(2, 3), to(0, 0), 0), null)
})

test('regular shapes are true on the ground, and turn with the map', () => {
  const areaOf = (kind: Parameters<typeof figure>[0], end: LngLat, bearing = 0) => areaSqMi(figureOf(kind, DENVER, end, bearing).parts)
  near(areaOf('rectangle', to(2, 1)), 2)
  near(areaOf('square', to(-2, 1)), 4)
  near(areaOf('hexagon', to(0, 1)), 2.598)
  near(areaOf('circle', to(0.6, 0.8)), Math.PI, 0.01)
  const [, corner] = figure('rectangle', DENVER, to(1, 1), 45)
  isAt(corner!, 0, 0)
  isAt(figure('rectangle', DENVER, to(1, -1), 45)[1]!, 1, -1)
  const circle = { ...polygon([]), ...figureOf('circle', DENVER, to(1, 0), 0) }
  assert.equal(handlesOf(circle).length, 4)
  isSound(circle)
})

test('a line keeps its bend while its ends move, and is a plain line again when straight', () => {
  const plain = line([to(0, 0), to(2, 0), to(2, 2)])
  const [side] = middlesOf(plain)
  isAt(side!.at, 1, 0)
  const bent = setBend(plain, side!, 0.5) as RouteFeature
  assert.deepEqual([bent.type, bent.bends, bent.straight, handlesOf(bent).length], ['route', [{ leg: 0, bend: 0.5 }], [1], 3])
  isAt(middlesOf(bent)[0]!.at, 1, 0.5)
  const moved = moveHandle(bent, { part: 0, ring: 0, index: 1 }, to(4, 0)) as RouteFeature
  isAt(middlesOf(moved)[0]!.at, 2, 1)
  isSound(moved)
  assert.deepEqual(setBend(bent, side!, 0), plain)
  assert.equal((setFollows(bent, 0, true) as RouteFeature).bends, undefined)
  isAt(middlesOf(reversedPath(bent)).at(-1)!.at, 1, 0.5)
  assert.deepEqual(bendsFor(plain, { part: 0, ring: 0, leg: 1 }, to(3, 1)).neat.map((one) => Math.round(one * 100) / 100), [0], 'a right angle has no smooth bend')
  assert.deepEqual(bendsFor(line([to(0, 0), to(1, 0), to(2, 1)]), { part: 0, ring: 0, leg: 1 }, to(1.5, 0)).neat.length, 2)
})

test('a point in the middle keeps the form, and without it the bend is whole again', () => {
  const bent = setBend(line([to(0, 0), to(2, 0)]), { part: 0, ring: 0, leg: 0 }, 0.5) as RouteFeature
  const { feature, handle } = cutMiddle(bent, middlesOf(bent)[0]!)
  assert.equal(handle.index, 1)
  near(lengthMi((feature as RouteFeature).path), lengthMi(bent.path))
  isSound(feature)
  near((removeHandle(feature, handle) as RouteFeature).bends![0]!.bend, 0.5, 1e-3)
  // Along streets the way stays, with nothing to ask for.
  const street: RouteFeature = { type: 'route', id: 'r', name: 'r', path: [to(0, 0), to(0, 1), to(1, 1), to(3, 1)], waypoints: [0, 3] }
  const cut = cutMiddle(street, middlesOf(street)[0]!).feature as RouteFeature
  assert.deepEqual([cut.waypoints, cut.pending, cut.path.length], [[0, 2, 3], undefined, 4])
  isAt(cut.path[2]!, 1, 1)
  isSound(cut)
  const [head, tail] = splitPath(bent, { segIndex: (bent.path.length - 1) / 2, t: 0 }, 'other')!
  near(lengthMi(head.path), lengthMi(tail.path))
  assert.equal((tail as RouteFeature).bends!.length, 1)
  for (const one of [head, tail]) isSound(one)
})

test('the sides of a polygon bend too', () => {
  const plain = polygon([to(0, 0), to(2, 0), to(2, 2), to(0, 2), to(0, 0)])
  const bottom = sideNear(plain, to(1, -0.1))
  assert.deepEqual([bottom.leg, bottom.bend], [0, 0])
  near(bottom.away, 528, 3)
  const bent = setBend(plain, bottom, -1) as PolygonFeature
  near(areaSqMi(bent.parts), 4 + Math.PI / 2, 0.01)
  assert.equal(handlesOf(bent).length, 4)
  const last = setBend(bent, sideNear(bent, to(0, 1)), 0.2) as PolygonFeature
  assert.equal(last.bends!.length, 2)
  const moved = moveHandle(last, { part: 0, ring: 0, index: 0 }, to(-1, 0)) as PolygonFeature
  const fewer = removeHandle(moved, { part: 0, ring: 0, index: 2 }) as PolygonFeature
  for (const one of [bent, last, moved, fewer]) isSound(one)
  assert.deepEqual([setBend(bent, bottom, 0), handlesOf(fewer).length], [plain, 3])
  const other = { ...bent, parts: [[plain.parts[0]![0]!.map(([lng, lat]) => [lng + 1, lat] as LngLat)], ...bent.parts], bends: bent.bends!.map((one) => ({ ...one, part: 1 })) }
  const triangle = removeHandle(other, { part: 0, ring: 0, index: 0 })!
  const one = removeHandle(triangle, { part: 0, ring: 0, index: 0 }) as PolygonFeature
  assert.deepEqual([one.parts.length, one.bends![0]!.part], [1, 0])
  assert.equal(mergePolygons([bent, plain]).bends, undefined)
  isSound(one)
})

test('a transit route is split into two, each with its stops both ways', () => {
  const project = sampleProject()
  const add = (feature: Feature) => { project.features[feature.id] = feature; project.order.push(feature.id) }
  for (const [i, east] of [0, 1, 2, 3].entries()) add({ type: 'point', id: `s${i}`, name: `Stop ${i}`, at: to(east + 90, 0), role: 'stop' })
  add({ ...line([to(90, 0), to(93, 0)]), id: 'long' })
  const id = makeTransitRoute(project, 'long')!
  project.transitRoutes[id]!.riders = { weekday: 900 }
  const [head, tail] = splitPath(project.features.long as LineFeature, { segIndex: 0, t: 1 / 3 }, 'new')!
  const second = splitTransitRoute(project, id, [head, tail])!
  const stops = (route: string) => project.transitRoutes[route]!.directions.map(({ patterns }) => stopsOf(project, patterns[0]!))
  assert.deepEqual([stops(id), stops(second)], [[['s0', 's1'], ['s1', 's0']], [['s1', 's2', 's3'], ['s3', 's2', 's1']]])
  assert.equal(project.order.indexOf(second), project.order.indexOf(id) + 1)
  assert.ok([id, second].every((one) => !project.transitRoutes[one]!.riders), 'a count of the whole is of neither part')
  assert.deepEqual(brokenLinks(project), [])
})
