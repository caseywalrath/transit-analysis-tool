import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Project } from '../src/project/types.ts'
import { resultToReopen, sameAbout } from '../src/ui/reopen.ts'
import { sampleProject } from './fixtures/sample.ts'

/** Two of a kind, about one transit route each, and one about all of them. */
function withCosts(): { project: Project; routes: [string, string] } {
  const project = sampleProject()
  const routes = Object.keys(project.transitRoutes).slice(0, 2) as [string, string]
  const cost = (id: string, chosen: 'all' | string[]) => { project.results[id] = { id, name: id, kind: 'cost', inputsHash: '', inputs: { routes: chosen }, output: null } as never; project.order.unshift(id) }
  for (const [id, one] of Object.entries(project.results)) if (one.kind === 'cost') { delete project.results[id]; project.order = project.order.filter((other) => other !== id) }
  cost('all', 'all')
  cost('first', [routes[0]])
  return { project, routes }
}
test('an analysis goes back to its last result, unless something else is selected', () => {
  const { project, routes: [first, second] } = withCosts()
  const reopened = (keys: string[], old: string[] = []) => resultToReopen(project, 'cost', keys, (id) => old.includes(id))
  assert.equal(reopened([]), 'first')
  assert.equal(reopened([first]), 'first')
  assert.equal(reopened([second]), null)
  // The result that is selected, and not the last one.
  assert.equal(reopened(['all']), 'all')
  // Something that it could never be about says nothing.
  const point = Object.values(project.features).find(({ type }) => type === 'point')!.id
  assert.equal(reopened([point]), 'first')
  // One that is locked with old figures stays as it is.
  assert.equal(reopened([], ['first']), null)
  assert.equal(resultToReopen(project, 'equity', [], () => false), Object.values(project.results).find(({ kind }) => kind === 'equity')?.id ?? null)
})
test('one more about the same leaves out how it was worked out', () => {
  assert.deepEqual(sameAbout({ kind: 'stops', inputs: { routes: ['a'], closeFt: 700, show: 'transfers' } } as never), { routes: ['a'] })
})
