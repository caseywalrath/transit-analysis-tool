import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classCount, classesBy, decimalsOf, colorBy, NO_DATA } from '../src/project/colorBy.ts'

const rows = (values: readonly unknown[]) => values.map((value) => ({ properties: value === undefined ? {} : { it: value } }))

test('many numbers become five classes that end at round numbers, or as many as were asked for in another way', () => {
  const hundred = rows(Array.from({ length: 100 }, (_, i) => i))
  const by = colorBy('it', hundred)!
  assert.deepEqual([by.numbers, by.edges], [true, [0, 20, 40, 60, 80, 99]])
  assert.deepEqual(classesBy(by).map(({ label }) => label), ['Up to 20', '20–40', '40–60', '60–80', 'Over 80'])
  // What the field says is what the legend says.
  assert.deepEqual([decimalsOf([0, 22.5, 60]), decimalsOf([0, 21.123456, 60]), decimalsOf([0, 0.25, 1])], [1, 0, 3])
  assert.deepEqual(classesBy({ column: 'it', numbers: true, edges: [0, 21.123456, 60] }).map(({ label }) => label), ['Up to 21', 'Over 21'])
  // Nearly all the same: two classes, and neither is one number.
  const tied = colorBy('it', rows([...Array<number>(90).fill(0), 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), { method: 'quantile' })!
  assert.deepEqual(classesBy(tied).map(({ label }) => label), tied.edges!.length === 3 ? ['Up to 0', 'Over 0'] : [])
  const seven = colorBy('it', hundred, { method: 'quantile', count: 7 })!
  assert.deepEqual([seven.method, seven.count, classCount(seven)], ['quantile', 7, 7])
  assert.equal(new Set(classesBy(seven).map(({ color }) => color)).size, 7)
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
