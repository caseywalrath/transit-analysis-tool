import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Layer, ShapesSource } from '../src/project/types.ts'

// The map code reads layers through the open session, which wants a browser.
const { paintingOf } = await import('../src/map/layerShapes.ts')
const layer = (more: Partial<Layer> & { has: ShapesSource['has'] }): Layer => {
  const { has, ...rest } = more
  return { id: 'parks', name: 'Parks', source: { kind: 'shapes', fileId: 'f', has }, ...rest }
}

test('a layer is painted by what it holds, areas under lines under points', () => {
  const kinds = (...has: ShapesSource['has']) => paintingOf(layer({ has })).map(({ type }) => type)
  assert.deepEqual([kinds('point'), kinds('line'), kinds('polygon'), kinds('point', 'line', 'polygon')], [['circle'], ['line'], ['fill', 'line'], ['fill', 'line', 'circle']])
})
test('its look and whether it is hidden go into every part', () => {
  const parts = paintingOf(layer({ has: ['line', 'polygon'], hidden: true, look: { color: '#123456', width: 4, opacity: 0.5, fill: 0.3, dash: 'dashed' } }))
  assert.deepEqual(parts.map(({ id, layout }) => [id, layout?.visibility]), [['layer:parks:fill', 'none'], ['layer:parks:line', 'none']])
  const [fill, line] = parts.map(({ paint }) => paint as Record<string, unknown>)
  assert.deepEqual([fill!['fill-color'], fill!['fill-opacity']], ['#123456', 0.3])
  assert.deepEqual([line!['line-color'], line!['line-width'], line!['line-opacity'], line!['line-dasharray']], ['#123456', 4, 0.5, [2.5, 1.8]])
})
