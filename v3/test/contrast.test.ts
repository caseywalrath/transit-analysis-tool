import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
const tokens = new Map([...css.matchAll(/--([\w-]+):(?:light-dark\((#\w{6}),(#\w{6})\)|(#\w{6}));/g)].map(([, name, light, dark, both]) => [name!, { light: light ?? both!, dark: dark ?? both! }]))

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

const TEXT = 4.5
const EDGE = 3
const PAIRS: [ink: string, ground: string, least: number][] = [
  ...['ink', 'ink-2', 'muted', 'navy', 'danger'].flatMap((ink) => ['surface', 'panel', 'raised', 'hover', 'soft'].map((ground): [string, string, number] => [ink, ground, TEXT])),
  ['warn', 'warn-soft', TEXT],
  ['on-navy', 'navy-fill', TEXT],
  ['on-navy', 'navy-hover', TEXT],
  ...[0, 1].map((at): [string, string, number] => ['on-every', `every-${at}`, TEXT]),
  ['in-every', 'every-2', TEXT],
  ...[3, 4].map((at): [string, string, number] => ['low-every', `every-${at}`, TEXT]),
  ...['control-edge', 'focus'].flatMap((ink) => ['surface', 'panel', 'raised'].map((ground): [string, string, number] => [ink, ground, EDGE])),
]

for (const mode of ['light', 'dark'] as const) {
  test(`colors are readable in ${mode} mode`, () => {
    for (const [ink, ground, least] of PAIRS) {
      const a = tokens.get(ink)?.[mode]
      const b = tokens.get(ground)?.[mode]
      assert.ok(a && b, `missing ${ink} or ${ground}`)
      assert.ok(contrast(a, b) >= least, `${ink} on ${ground}: ${contrast(a, b).toFixed(2)}, needs ${least}`)
    }
  })
}

test('rules use tokens, never raw colors or font sizes', () => {
  const rules = css.replace(/:root\{[\s\S]*?\n\}/, '')
  assert.doesNotMatch(rules, /#[0-9a-f]{3,8}\b|\brgba?\(|font-size:\s*\d/i)
})
