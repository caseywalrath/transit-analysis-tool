import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hexOf, partsOf, readColor } from '../src/project/colors.ts'
import { textBox } from '../src/textBox.ts'

/** Every letter is half as wide as the text is large. */
const measure = (text: string) => text.length / 2
const box = (text: string, size: number, width?: number) => textBox({ text, ...(width && { width }) }, size, measure)

test('a label breaks between words once it is ten times as wide as its size, or as wide as was set', () => {
  assert.deepEqual(box('Civic Center', 20), { lines: ['Civic Center'], width: 120, height: 24 })
  assert.deepEqual(box('Colfax Avenue at Federal Boulevard', 10).lines, ['Colfax Avenue at', 'Federal Boulevard'])
  assert.deepEqual(box('Colfax Avenue at Federal Boulevard', 10, 70).lines, ['Colfax Avenue', 'at Federal', 'Boulevard'])
  assert.deepEqual(box('Colfax Avenue at Federal Boulevard', 10, 400), { lines: ['Colfax Avenue at Federal Boulevard'], width: 170, height: 12 })
})
test('its box is as wide as was set while that breaks it, and never narrower than a word', () => {
  assert.equal(box('Colfax Avenue at Federal Boulevard', 10, 70).width, 70)
  assert.deepEqual(box('Boulevard', 10, 20), { lines: ['Boulevard'], width: 45, height: 12 })
})
test('lines that were typed stay, empty ones too', () => {
  assert.deepEqual(box('Draft\n\nNot for release', 10, 60).lines, ['Draft', '', 'Not for', 'release'])
})
test('a color is read the ways people write it', () => {
  for (const text of ['#1f6fb2', '1F6FB2', ' #1f6fb2 ', '31, 111, 178', 'rgb(31, 111, 178)', '31 111 178']) assert.equal(readColor(text), '#1f6fb2', text)
  assert.equal(readColor('#17b'), '#1177bb')
  for (const text of ['', 'blue', '256, 0, 0', '#1f6fb']) assert.equal(readColor(text), null, text)
  assert.equal(hexOf(partsOf('#0a0b0c')), '#0a0b0c')
})
