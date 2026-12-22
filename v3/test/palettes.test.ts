import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkGolden } from './golden.ts'
import { allows, gradientColors, list, matchExpr, familyOf, rampColors, rgba, shade, withAlpha } from '../src/engines/palettes.ts'

test('an unknown palette belongs to no family, so a restricted layer refuses it', () => {
  // Hand-worked: familyOf gives null for "nope", which is in no allowed list.
  assert.equal(allows({ allow: ['sequential'] }, 'nope'), false)
})

test('a shade amount above 1 is clamped to black', () => {
  // Hand-worked: the amount is capped at 1, so every channel is multiplied by 0.
  assert.equal(shade('#3b82f6', 2), '#000000')
})

test('a non-finite alpha is replaced by 1', () => {
  // Hand-worked: NaN is not a finite number, so the alpha defaults to 1.
  assert.equal(rgba('#000000', Number.NaN), 'rgba(0, 0, 0, 1)')
})

await checkGolden('layer-palettes', {
  'LayerPalette.rampColors': rampColors,
  'LayerPalette.matchExpr': matchExpr,
  'LayerPalette.familyOf': familyOf,
  'LayerPalette.allows': allows,
  'LayerPalette.list': list,
  'LayerPalette.gradientColors': gradientColors,
  'LayerPalette.rgba': rgba,
  'LayerPalette.withAlpha': withAlpha,
  'LayerPalette.shade': shade
})
