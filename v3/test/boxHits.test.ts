import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bboxIntersectsRect, bboxOf, combineKeys, lineHits, normRect, pointInRect, pointInRing, polygonHits, ringTest, segmentIntersectsRect, type XY } from '../src/engines/boxHits.ts'
import { checkGolden } from './golden.ts'

await checkGolden('box-select', {
  'App.boxSelectGeom.combineKeys': combineKeys,
  'App.boxSelectGeom.normRect': normRect,
  'App.boxSelectGeom.pointInRect': pointInRect,
  'App.boxSelectGeom.segmentIntersectsRect': segmentIntersectsRect,
  'App.boxSelectGeom.pointInRing': pointInRing,
  'App.boxSelectGeom.bboxOf': bboxOf,
  'App.boxSelectGeom.bboxIntersectsRect': bboxIntersectsRect,
  'App.boxSelectGeom.lineHits': lineHits,
  'App.boxSelectGeom.polygonHits': polygonHits
})

test('a long ring says the same of every place as going around it', () => {
  // A star, whose edges cross many heights, with places on its corners and level with them.
  const star = Array.from({ length: 80 }, (_, i): XY => { const [far, angle] = [i % 2 ? 1 : 0.4, (i / 80) * 2 * Math.PI]; return [far * Math.cos(angle), far * Math.sin(angle)] })
  const places = [...star, ...Array.from({ length: 1600 }, (_, i): XY => [(i % 40) / 18 - 1.1, Math.floor(i / 40) / 18 - 1.1])]
  for (const ring of [star, [...star, star[0]!], star.toReversed(), star.slice(0, 5), star.map(([x]): XY => [x, 0])]) {
    const isIn = ringTest(ring)
    assert.deepEqual(places.map(isIn), places.map((at) => pointInRing(at, ring)))
  }
})
