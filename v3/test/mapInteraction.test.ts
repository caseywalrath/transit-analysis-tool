import assert from 'node:assert/strict'
import test from 'node:test'
import { newProject } from '../src/project/create.ts'
import { canRemove, removeItems } from '../src/project/arrange.ts'
import { assignableRoutes, feedView, inView } from '../src/project/mapInteraction.ts'
import type { FeedLayer } from '../src/project/routes.ts'
import type { TransitRoute } from '../src/project/types.ts'

test('a proposed replacement leaves the original in Existing', () => {
  const project = newProject()
  const feed = { id: 'a', source: { kind: 'feed', hiddenRouteIds: ['z'] } } as FeedLayer
  project.layers.a = feed
  project.transitRoutes.b = { id: 'b', replaces: ['a/x'] } as TransitRoute
  const routes = [{ id: 'x' }, { id: 'z' }]
  assert.deepEqual(feedView(project, feed, routes, 'existing').hidden, ['z'])
  assert.deepEqual(feedView(project, feed, routes, 'proposed').hidden, ['z', 'x'])
  assert.deepEqual(feedView(project, feed, routes, 'changes').colors.existing, ['x'])
  assert.deepEqual(assignableRoutes(project, ['a/x', 'a#stop', 'b', 'a/y']), ['b', 'a/y'])
  assert.equal(inView('all', null), false)
  assert.deepEqual(feed.source.hiddenRouteIds, ['z'])
})

test('a locked polygon protects the entire deletion batch and group', () => {
  const project = newProject()
  project.groups.g = { id: 'g', name: 'Group' }
  project.features.a = { id: 'a', name: 'Area', type: 'polygon', parts: [], locked: true, groupId: 'g' }
  project.features.b = { id: 'b', name: 'Other', type: 'polygon', parts: [] }
  project.order = ['g', 'a', 'b']
  assert.equal(canRemove(project, ['g']), false)
  removeItems(project, ['b', 'a'])
  assert.deepEqual(project.order, ['g', 'a', 'b'])
})
