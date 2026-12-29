import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SUPPORTED } from '../src/engines/demand.ts'
import { FEW_RUNNING, tunedTo, type Running } from '../src/engines/tuning.ts'
import { assume, limitsOf } from '../src/project/assumptions.ts'
import { newProject } from '../src/project/create.ts'
import { applySupportedSet, applyTuned, outOfOrder, SUPPORTED_SETS, supportedFrom, supportedSet, tunedNow, untuned } from '../src/project/supportedSets.ts'
import { isAdjusted, resetSettings } from '../src/project/settings.ts'

test('a project starts with the usual densities, and choosing a set replaces them all', () => {
  const project = newProject()
  assert.equal(supportedSet(project.study)?.id, 'usual')
  assume(project, 'everyHigh', 10)
  assert.deepEqual([supportedSet(project.study), supportedFrom(project.study)], [null, 'Your own'])
  for (const set of SUPPORTED_SETS) {
    applySupportedSet(project, set)
    assert.equal(supportedSet(project.study)?.id, set.id)
    assert.deepEqual(limitsOf(project.study).map(({ every }) => every), [15, 30, 60])
  }
  applySupportedSet(project, SUPPORTED_SETS[0]!)
  assert.deepEqual([limitsOf(project.study), project.study.assumptions], [SUPPORTED, newProject().study.assumptions])
})
test('every set asks for more people the higher the rating', () => {
  for (const { densities: [high, medium, low] } of SUPPORTED_SETS) assert.ok(high > medium && medium > low)
})

const running = (every: number | null, densities: readonly number[], gaps = 0): Running[] => densities.map((density) => ({ density, every, gaps }))
test('a density follows from the routes that have its frequency', () => {
  const routes = [...running(15, [50, 20, 30, 40, 10, 24, 60, 70]), ...running(33, [12, 14, 16, 18, 20]), ...running(60, [9, 8]), ...running(null, [900]), ...running(240, [1]), ...running(15, [1, 1, 1, 1], 0.4)]
  const found = tunedTo(routes, SUPPORTED)
  assert.deepEqual(found, [{ density: 20, routes: 8 }, { density: 14, routes: 5 }, { density: null, routes: 2 }])
  // Three in four of them reach it.
  assert.ok(routes.filter(({ every, density, gaps }) => every === 15 && !gaps && density >= 20).length / 8 >= 0.75)
  // The minutes that a rating stands for say which routes it is about.
  assert.deepEqual(tunedTo(routes, [{ every: 10 }, { every: 15 }, { every: 60 }]).map(({ routes: count }) => count), [0, 8, 7])
})
test('a network sets the densities until one of them is changed, and Reset takes them back', () => {
  const project = newProject()
  const found = [{ density: 22.6, routes: 19 }, { density: 16.5, routes: 34 }, { density: null, routes: FEW_RUNNING - 1 }]
  applyTuned(project, 'Red River Transit', found)
  assert.deepEqual(limitsOf(project.study).map(({ density }) => density), [22.6, 16.5, 6.5])
  assert.deepEqual([supportedFrom(project.study), untuned(tunedNow(project.study)!), outOfOrder(project.study)], ['Tuned to Red River Transit', [2], null])
  assume(project, 'densityHigh', 25)
  assert.deepEqual([supportedFrom(project.study), tunedNow(project.study)], ['Your own', null])
  resetSettings(project, 'supported')
  assert.deepEqual([supportedFrom(project.study), project.study.tuned, isAdjusted(project, 'supported')], ['Rhode Island standards', undefined, false])
})
test('a rating that kept its published density can end up below the next one', () => {
  const project = newProject()
  applyTuned(project, 'Red River Transit', [{ density: null, routes: 1 }, { density: 41, routes: 12 }, { density: 14.9, routes: 9 }])
  assert.equal(outOfOrder(project.study), 0)
})
