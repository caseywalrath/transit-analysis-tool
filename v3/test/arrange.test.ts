import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupItems, moveItems, removeItems, rename, replaceInResults, setHidden, ungroup } from '../src/project/arrange.ts'
import { brokenLinks } from '../src/project/check.ts'
import { extentOf, membersOf, nameOf, usedBy } from '../src/project/items.ts'
import { listedOrder, search, sections } from '../src/project/list.ts'
import { createProjectStore } from '../src/project/store.ts'
import type { Project } from '../src/project/types.ts'
import { unmakeTransitRoute } from '../src/project/transit.ts'
import { sampleProject } from './fixtures/sample.ts'

function after(change: (draft: Project) => void, start = sampleProject()): Project {
  const store = createProjectStore(start)
  store.edit('test', change)
  assert.deepEqual(brokenLinks(store.get()), [])
  return store.get()
}
const shape = (project: Project) => sections(project).map(({ id, rows }) => [id, rows.map((row) => (row.members ? [row.id, ...row.members.map((member) => member.id)] : row.id))])

test('the sample project is sound', () => assert.deepEqual(brokenLinks(sampleProject()), []))

test('the list shows transit routes instead of their drawings and stops, and every section', () => {
  assert.deepEqual(shape(sampleProject()), [['studyAreas', []], ['results', []], ['transitRoutes', ['r15', 'r0']], ['zones', []], ['features', ['label', 'site', ['ideas', 'note-point', 'trail'], 'downtown']], ['layers', []]])
  assert.deepEqual(listedOrder(sampleProject()), ['r15', 'r0', 'label', 'site', 'ideas', 'note-point', 'trail', 'downtown'])
})

/** With a coverage result and an area profile about these. */
function asked(routes: string[] | 'all', ids: string[], areaId?: string): Project {
  const project = sampleProject()
  const rest = { inputsHash: '', output: null }
  project.results = {
    cover: { ...rest, id: 'cover', name: 'Coverage', kind: 'coverage', inputs: { routes, time: 'Midday', ...(areaId && { areaId }) } },
    prof: { ...rest, id: 'prof', name: 'Area profile', kind: 'areaProfile', shade: 'residents', inputs: { ids } },
  }
  project.order.unshift('cover', 'prof')
  return project
}
const inputsOf = ({ results }: Project) => Object.fromEntries(Object.values(results).map(({ id, inputs }) => [id, inputs]))

test('a transit route that is only a drawing again takes its results along, or leaves them', () => {
  assert.deepEqual(inputsOf(after((draft) => { unmakeTransitRoute(draft, 'r0') }, asked(['r15', 'r0'], ['r0', 'site']))), { cover: { routes: ['r15'], time: 'Midday' }, prof: { ids: ['broadway-path', 'site'] } })
  const gone = after((draft) => { unmakeTransitRoute(draft, 'r0') }, asked(['r0'], ['r15']))
  assert.deepEqual([Object.keys(gone.results), gone.order.includes('cover')], [['prof'], false])
})

test('results about a drawing that is merged go on with what it became', () => {
  const merged = after((draft) => {
    draft.features.other = { ...draft.features.downtown!, id: 'other' } as Project['features'][string]
    draft.order.push('other')
    replaceInResults(draft, ['downtown'], ['other'])
    removeItems(draft, ['downtown'])
  }, asked('all', ['downtown'], 'downtown'))
  assert.deepEqual(inputsOf(merged), { cover: { routes: 'all', time: 'Midday', areaId: 'other' }, prof: { ids: ['other'] } })
})

test('a group moves to Transit routes once it holds one', () => {
  assert.deepEqual(shape(after((draft) => moveItems(draft, ['r0'], { before: 'note-point', groupId: 'ideas' }))),
    [['studyAreas', []], ['results', []], ['transitRoutes', ['r15', ['ideas', 'r0', 'note-point', 'trail']]], ['zones', []], ['features', ['label', 'site', 'downtown']], ['layers', []]])
})

test('search finds names, numbers and stop codes, best matches first', () => {
  const project = after((draft) => { const stop = draft.features['s-york']!; if (stop.type === 'point') stop.stopCode = 'B-220' })
  assert.deepEqual(search(project, 'broadway').map(({ id }) => id), ['r0', 's-alameda', 'broadway-path', 's-broadway'])
  assert.deepEqual(search(project, '15 c').map(({ id }) => id), ['r15'])
  assert.deepEqual(search(project, 'b-22').map(({ id }) => id), ['s-york'])
  assert.deepEqual(search(project, '  '), [])
})

test('deleting a transit route takes its drawing and stops, but not shared ones', () => {
  const project = after((draft) => removeItems(draft, ['r15']))
  assert.deepEqual(Object.keys(project.features).sort(), ['broadway-path', 'downtown', 'label', 'note-point', 's-alameda', 's-broadway', 'site', 'trail'])
})

test('deleting both transit routes leaves none of their parts', () => {
  assert.deepEqual(Object.keys(after((draft) => removeItems(draft, ['r15', 'r0'])).features).sort(), ['downtown', 'label', 'note-point', 'site', 'trail'])
})

test('deleting a path deletes the transit route that has no other', () => {
  const project = after((draft) => removeItems(draft, ['colfax-path']))
  assert.deepEqual(Object.keys(project.transitRoutes), ['r0'])
  assert.equal(project.features['s-york'], undefined)
})

test('deleting a stop unlinks it everywhere', () => {
  const project = after((draft) => removeItems(draft, ['s-broadway']))
  assert.deepEqual(project.transitRoutes['r15']!.directions[1]!.patterns[0]!.stopIds, ['s-federal', 's-york'])
  assert.equal(usedBy(project).has('s-broadway'), false)
})

test('deleting twice in one edit is safe', () => {
  assert.deepEqual(Object.keys(after((draft) => { removeItems(draft, ['r15']); removeItems(draft, ['r0', 'gone']) }).transitRoutes), [])
})

test('deleting a group deletes its members, and a group empties away', () => {
  assert.equal(after((draft) => removeItems(draft, ['ideas'])).features['trail'], undefined)
  assert.deepEqual(after((draft) => removeItems(draft, ['trail', 'note-point'])).groups, {})
  assert.deepEqual(after((draft) => moveItems(draft, ['trail', 'note-point'], { before: null })).groups, {})
})

test('deleting the study area clears the setting', () => {
  assert.equal(after((draft) => removeItems(draft, ['downtown']), after((draft) => { draft.study.areaId = 'downtown' })).study.areaId, null)
})

test('several things move together and keep their order', () => {
  const project = after((draft) => moveItems(draft, ['downtown', 'site'], { before: 'label' }))
  assert.deepEqual(listedOrder(project), ['r15', 'r0', 'site', 'downtown', 'label', 'ideas', 'note-point', 'trail'])
  assert.deepEqual(listedOrder(after((draft) => moveItems(draft, ['label'], { before: null }))).at(-1), 'label')
})

test('grouping and ungrouping', () => {
  const grouped = after((draft) => groupItems(draft, 'g', 'Corridor', ['site', 'r0', 'label']))
  assert.deepEqual(membersOf(grouped, 'g'), ['label', 'r0', 'site'])
  assert.deepEqual(shape(grouped)[2], ['transitRoutes', [['g', 'label', 'r0', 'site'], 'r15']])
  const undone = after((draft) => ungroup(draft, 'g'), grouped)
  assert.deepEqual(listedOrder(undone), listedOrder(sampleProject()))
  assert.deepEqual(after((draft) => groupItems(draft, 'g', 'Empty', ['gone'])).groups, sampleProject().groups)
})

test('hiding, showing and renaming', () => {
  const hidden = after((draft) => setHidden(draft, ['r15', 'ideas'], true))
  assert.deepEqual([hidden.transitRoutes['r15']!.hidden, hidden.groups['ideas']!.hidden], [true, true])
  assert.equal('hidden' in after((draft) => setHidden(draft, ['r15'], false), hidden).transitRoutes['r15']!, false)
  assert.equal(nameOf(after((draft) => rename(draft, 'r15', ' East Colfax ')).transitRoutes['r15']!), '15 East Colfax')
  assert.equal(after((draft) => rename(draft, 'site', '  ')).features['site']!.name, 'Union Station')
})

test('the extent covers a transit route through its paths', () => {
  assert.deepEqual(extentOf(sampleProject(), ['r15', 'site']), [[-105.0251, 39.7402], [-104.9403, 39.7527]])
  assert.equal(extentOf(sampleProject(), ['ideas']), null)
})
