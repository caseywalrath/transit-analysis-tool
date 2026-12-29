// Where a route or a segment stands in its network.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rankerOf, type Standing } from '../src/engines/ranks.ts'

const standing = (weight: number, density: number, residents = density, jobs = 0): Standing => ({ weight, density, residents, jobs })

test('a percentile is the share of the network with less, by weight', () => {
  const rank = rankerOf([standing(1, 5), standing(3, 10), standing(4, 20), standing(2, 40)])
  assert.deepEqual([5, 10, 20, 40].map((density) => rank(standing(1, density)).density), [1, 10, 40, 80])
  assert.equal(rank(standing(1, 1000)).density, 99)
})
test('residents and jobs are ranked apart from the two together', () => {
  const rank = rankerOf([standing(1, 30, 20, 5), standing(1, 32, 2, 15), standing(1, 10, 8, 1), standing(1, 5, 3, 1)])
  assert.deepEqual(rank(standing(1, 32, 2, 15)), { density: 75, residents: 1, jobs: 75 })
})
test('those that are the same have the same percentile, below which are only those with less', () => {
  const rank = rankerOf([standing(1, 5), standing(1, 10), standing(1, 10), standing(1, 10)])
  assert.equal(rank(standing(1, 10)).density, 25)
})
