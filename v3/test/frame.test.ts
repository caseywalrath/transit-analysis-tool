import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moveItems, setHidden } from '../src/project/arrange.ts'
import { inkOn, ROUTE_COLORS } from '../src/project/colors.ts'
import { sections } from '../src/project/list.ts'
import type { Id, Project } from '../src/project/types.ts'
import { miles, squareMiles } from '../src/format.ts'
import { dropAt, movingWith, stepMove, visibleRows } from '../src/ui/list/moves.ts'
import { visibility } from '../src/ui/visibility.ts'
import { sampleProject } from './fixtures/sample.ts'

// The list reads: transit routes r15, r0; features label, site, Ideas (note-point, trail), downtown.
const project = sampleProject()
const listed = sections(project)
const rows = visibleRows(listed, new Set())

const after = (ids: Id[], to: { before: Id | null; groupId?: Id }) => {
  const draft: Project = structuredClone(project)
  moveItems(draft, ids, to)
  return sections(draft).flatMap(({ rows: top }) => top.map((row) => (row.members ? `${row.id}(${row.members.map(({ id }) => id).join()})` : row.id)))
}
const drop = (ids: Id[], over: Id, share: number) => {
  const found = dropAt(project, listed, rows, ids, over, share)
  return found && after(ids, found)
}
const step = (ids: Id[], by: -1 | 1) => {
  const found = stepMove(project, listed, rows, ids, by)
  return found && after(ids, found)
}

test('the rows start as the tests expect', () => {
  assert.deepEqual(rows.map(({ row }) => row.id), ['r15', 'r0', 'label', 'site', 'ideas', 'note-point', 'trail', 'downtown'])
  assert.deepEqual(visibleRows(listed, new Set(['ideas'])).map(({ row }) => row.id), ['r15', 'r0', 'label', 'site', 'ideas', 'downtown'])
})

test('dragging a selected row takes the selected rows of its section', () => {
  const selected = new Set(['r0', 'label', 'downtown'])
  assert.deepEqual(movingWith(rows, 'label', selected), ['label', 'downtown'])
  assert.deepEqual(movingWith(rows, 'site', selected), ['site'])
  assert.deepEqual(movingWith(rows, 'ideas', selected), ['ideas'])
})

test('the middle of a group row, and a gap between members, join the group', () => {
  assert.deepEqual(drop(['site'], 'ideas', 0.5), ['r15', 'r0', 'label', 'ideas(note-point,trail,site)', 'downtown'])
  assert.deepEqual(drop(['site'], 'trail', 0.2), ['r15', 'r0', 'label', 'ideas(note-point,site,trail)', 'downtown'])
})

test('dropping between top-level rows leaves the group', () => {
  assert.deepEqual(drop(['trail'], 'label', 0.2), ['r15', 'r0', 'trail', 'label', 'site', 'ideas(note-point)', 'downtown'])
  assert.deepEqual(drop(['trail'], 'downtown', 0.8), ['r15', 'r0', 'label', 'site', 'ideas(note-point)', 'downtown', 'trail'])
})

test('rows stay in their section, except that features may enter a group', () => {
  assert.equal(drop(['r0'], 'label', 0.2), null)
  assert.equal(drop(['r0'], 'ideas', 0.5), null)
  assert.equal(drop(['site'], 'r15', 0.2), null)
  assert.equal(drop(['ideas'], 'r15', 0.2), null)
})

test('a group moves as a whole', () => {
  assert.deepEqual(drop(['ideas'], 'label', 0.2), ['r15', 'r0', 'ideas(note-point,trail)', 'label', 'site', 'downtown'])
})

test('keyboard steps move among siblings and out of a group at its ends', () => {
  assert.deepEqual(step(['r0'], -1), ['r0', 'r15', 'label', 'site', 'ideas(note-point,trail)', 'downtown'])
  assert.equal(step(['r15'], -1), null)
  assert.deepEqual(step(['site'], 1), ['r15', 'r0', 'label', 'ideas(note-point,trail)', 'site', 'downtown'])
  assert.deepEqual(step(['note-point'], 1), ['r15', 'r0', 'label', 'site', 'ideas(trail,note-point)', 'downtown'])
  assert.deepEqual(step(['note-point'], -1), ['r15', 'r0', 'label', 'site', 'note-point', 'ideas(trail)', 'downtown'])
  assert.deepEqual(step(['trail'], 1), ['r15', 'r0', 'label', 'site', 'ideas(note-point)', 'trail', 'downtown'])
})

test('badge ink reads on every route color and on light ones', () => {
  assert.equal(new Set(ROUTE_COLORS.map(({ value }) => value)).size, 8)
  assert.equal(inkOn('#222222'), '#ffffff')
  assert.equal(inkOn('#ffee88'), '#000000')
  assert.equal(inkOn('#e53e3e'), '#000000')
})

test('lengths and areas are written in the unit that reads best', () => {
  assert.deepEqual([0.159, 0.2, 3.236, 12.34, 1234.5].map(miles), ['840 ft', '0.20 mi', '3.24 mi', '12.3 mi', '1,234.5 mi'])
  assert.deepEqual([0.019375, 0.1, 1.416, 1500].map(squareMiles), ['12.4 acres', '0.10 sq mi', '1.42 sq mi', '1,500.0 sq mi'])
})

/** What the Hide or Show entry says for these, and the flags left after choosing it. */
const toggled = (draft: Project, ids: Id[]) => {
  const { hidden, targets } = visibility(draft, ids)
  setHidden(draft, targets, !hidden)
  const flags = ['ideas', 'note-point', 'trail'].filter((id) => (draft.groups[id] ?? draft.features[id])!.hidden)
  return [hidden ? 'Show' : 'Hide', flags]
}

test('members hidden one by one are shown, not hidden again as a group', () => {
  const draft = structuredClone(project)
  setHidden(draft, ['note-point', 'trail'], true)
  assert.deepEqual(toggled(draft, ['note-point', 'trail']), ['Show', []])
  assert.deepEqual(toggled(draft, ['note-point', 'trail']), ['Hide', ['ideas']])
})

test('one member of a hidden group is shown by clearing the group too', () => {
  const draft = structuredClone(project)
  setHidden(draft, ['ideas'], true)
  assert.deepEqual(toggled(draft, ['trail']), ['Show', []])
  assert.deepEqual(toggled(draft, ['trail']), ['Hide', ['trail']])
  // The eye on a group row passes the group itself.
  setHidden(draft, ['note-point'], true)
  assert.deepEqual(toggled(draft, ['ideas']), ['Show', []])
})
