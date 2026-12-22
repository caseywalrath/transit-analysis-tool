import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkGolden } from './golden.ts'
import { anchorExpr, dotFilter, glyphColorFor, has, hex6, iconFilter, imageId, get, list, normalize, parseImageId, resolve } from '../src/engines/pointIcons.ts'

test('a missing color falls back to the built-in blue', () => {
  // Hand-worked: no color at all is treated like an unparseable one, so it gets the built-in hex.
  assert.equal(hex6(null), '2b6cb0')
})

await checkGolden('point-icons', {
  // The current app has no ring.
  'PointIcons.list': (group?: Parameters<typeof list>[0]) => list(group).filter(({ id }) => id !== 'ring'),
  'PointIcons.get': get,
  'PointIcons.has': has,
  'PointIcons.normalize': normalize,
  'PointIcons.hex6': hex6,
  'PointIcons.glyphColorFor': glyphColorFor,
  'PointIcons.imageId': imageId,
  'PointIcons.parseImageId': parseImageId,
  'PointIcons.resolve': resolve,
  'PointIcons.dotFilter': dotFilter,
  'PointIcons.iconFilter': iconFilter,
  'PointIcons.anchorExpr': anchorExpr
})
