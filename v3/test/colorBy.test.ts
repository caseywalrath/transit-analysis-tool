import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classCount, classesBy, colorBy, NO_DATA } from '../src/project/colorBy.ts'

const rows = (values: readonly unknown[]) => values.map((value) => ({ properties: value === undefined ? {} : { it: value } }))

test('many numbers become five classes with about as many shapes in each', () => {
  const by = colorBy('it', rows(Array.from({ length: 100 }, (_, i) => i)))!
  assert.equal(by.numbers, true)
  assert.deepEqual([by.edges!.length, by.edges![0], by.edges!.at(-1)], [6, 0, 99])
  const sizes = by.edges!.slice(1).map((edge, i) => Array.from({ length: 100 }, (_, n) => n).filter((n) => n >= by.edges![i]! && (n < edge || (i === 4 && n === edge))).length)
  assert.deepEqual(sizes, [20, 20, 20, 20, 20])
  assert.equal(classesBy(by).length, 5)
})
test('a few different numbers each keep a class', () => {
  const by = colorBy('it', rows([4, 2, 2, 6, 6, 6]))!
  assert.deepEqual(by.values, ['2', '4', '6'])
  assert.equal(classCount(by), 3)
})
test('text gets a color for each value, the most used first, and one for the rest', () => {
  const kinds = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm']
  const by = colorBy('it', rows(kinds.flatMap((kind, i) => Array<string>(20 - i).fill(kind))))!
  assert.deepEqual([by.values![0], by.more], ['a', true])
  const classes = classesBy(by)
  assert.deepEqual(classes.at(-1), { label: 'Other', color: NO_DATA })
  assert.equal(new Set(classes.map(({ color }) => color)).size, classes.length)
})
test('names, and columns with nothing in them, cannot color a layer', () => {
  assert.equal(colorBy('it', rows(Array.from({ length: 40 }, (_, i) => `Place ${i}`))), null)
  assert.equal(colorBy('it', rows([undefined, null, ''])), null)
  assert.equal(colorBy('other', rows([1, 2])), null)
})
test('a mix of numbers and text is text, and yes and no read as such', () => {
  assert.equal(colorBy('it', rows([1, 'two', 1]))!.numbers, undefined)
  assert.deepEqual(colorBy('it', rows([1, 'two', '1']))!.values, ['1', 'two'])
  assert.deepEqual(classesBy(colorBy('it', rows([true, false, true]))!).map(({ label }) => label), ['Yes', 'No'])
})
test('chosen colors stand in for those of the palette, and it can run the other way', () => {
  const by = colorBy('it', rows([1, 2, 3]))!
  const own = classesBy(by).map(({ color }) => color)
  assert.deepEqual(classesBy({ ...by, reverse: true }).map(({ color }) => color), own.toReversed())
  assert.deepEqual(classesBy({ ...by, colors: [undefined, '#123456'] as unknown as string[] }).map(({ color }) => color), [own[0], '#123456', own[2]])
})
