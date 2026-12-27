import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkGolden } from './golden.ts'
import { allows, gradientColors, list, listAll, matchExpr, familyOf, rampColors, rgba, shade, withAlpha } from '../src/engines/palettes.ts'

test('an unknown palette belongs to no family, so a restricted layer refuses it', () => {
  // Hand-worked: familyOf gives null for "nope", which is in no allowed list.
  assert.equal(allows({ allow: ['sequential'] }, 'nope'), false)
})

test('the new palettes come first, and work like the others', () => {
  const all = listAll()
  assert.deepEqual(all.slice(0, 3).map(({ id }) => id), ['teal', 'oranges', 'change'])
  assert.deepEqual(all.slice(3, 10).map(({ id }) => id), ['indigo', 'slate', 'cyan', 'burgundy', 'magenta', 'olive', 'gold'])
  assert.equal(all.length, list().length + 10)
  for (const { id } of all) {
    const colors = rampColors(id, 5)!
    assert.equal(new Set(colors).size, 5, id)
    assert.deepEqual(rampColors(id, 5, true), [...colors].reverse())
  }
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
