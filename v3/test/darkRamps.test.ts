import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { blend } from '../src/analyses/looks.ts'
import { isDark, isDarkPaper, paperOf } from '../src/baseMaps.ts'
import { classColors, listAll, ON_DARK } from '../src/engines/palettes.ts'
import { NO_DATA, noDataOn } from '../src/project/colorBy.ts'

const GROUND = paperOf({ id: 'dark' })
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number]
  return (high + 0.05) / (low + 0.05)
}
/** From one end to the other through a neutral middle. */
const TWO_ENDED = ['rdbu', 'quality', 'change']

test('every palette has one for dark ground', () => {
  assert.deepEqual(listAll().map(({ id }) => id).filter((id) => ON_DARK[id]?.length !== 5), [])
})

test('on dark ground the most is lightest, and the least can still be seen', () => {
  for (const [id, colors] of Object.entries(ON_DARK)) {
    const light = colors.map(luminance)
    const falls = TWO_ENDED.includes(id) ? [light.slice(0, 3).reverse(), light.slice(2)] : [light]
    for (const run of falls) for (const [i, value] of run.entries()) if (i) assert.ok(value > run[i - 1]!, `${id} does not get lighter at ${i}: ${colors.join()}`)
    for (const color of colors) assert.ok(contrast(color, GROUND) >= 1.7, `${color} of ${id}: ${contrast(color, GROUND).toFixed(2)}`)
  }
})

test('neighbors differ as they are drawn, half transparent over the map', () => {
  for (const [id, colors] of Object.entries(ON_DARK)) {
    const drawn = colors.map((color) => blend(color, 0.6, GROUND))
    drawn.forEach((color, i) => { if (i) assert.ok(contrast(color, drawn[i - 1]!) >= 1.1, `${id}: ${color} beside ${drawn[i - 1]}`) })
  }
})

test('more or fewer classes keep the ends, and turn around', () => {
  for (const n of [2, 3, 5, 7, 9]) {
    const colors = classColors('teal', n, false, true)!
    assert.equal(colors.length, n)
    assert.deepEqual([colors[0], colors.at(-1)], [ON_DARK.teal![0], ON_DARK.teal![4]])
    assert.deepEqual(classColors('teal', n, true, true), [...colors].reverse())
  }
  assert.equal(classColors('gone', 5, false, true), null)
})

test('a shape without a value is fainter than any with one', () => {
  assert.equal(noDataOn(false), NO_DATA)
  assert.ok(contrast(noDataOn(true), GROUND) < 1.95)
})

test('only the dark base map is dark ground', () => {
  assert.deepEqual(['dark', 'light', 'streets', 'imagery'].map((id) => [isDark({ id }), isDarkPaper(paperOf({ id }))]), [[true, true], [false, false], [false, false], [false, false]])
})

test('schedules have the colors of frequency on a map in each theme', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  const tokens = [0, 1, 2, 3, 4].map((at) => css.match(new RegExp(`--every-${at}:light-dark\\((#\\w{6}),(#\\w{6})\\)`))!.slice(1))
  assert.deepEqual(tokens.map(([, dark]) => dark), classColors('teal', 5, true, true))
})
