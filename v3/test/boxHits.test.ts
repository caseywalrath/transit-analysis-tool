import { bboxIntersectsRect, bboxOf, combineKeys, lineHits, normRect, pointInRect, pointInRing, polygonHits, segmentIntersectsRect } from '../src/engines/boxHits.ts'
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
