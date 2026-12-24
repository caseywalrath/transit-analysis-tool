// Where rows of the list can be moved to, by pointer or by keyboard.
import type { Row, Section, SectionId } from '../../project/list.ts'
import type { Id, Project } from '../../project/types.ts'

export interface VisibleRow {
  row: Row
  section: SectionId
  /** The group it is shown in. */
  parent?: Row
}

/** The rows on screen from top to bottom. */
export const visibleRows = (sections: readonly Section[], folded: ReadonlySet<Id>): VisibleRow[] =>
  sections.flatMap(({ id: section, rows }) =>
    rows.flatMap((row) => [{ row, section }, ...(folded.has(row.id) ? [] : (row.members ?? []).map((member) => ({ row: member, section, parent: row })))]),
  )

/** Selecting a group selects its members. Not for the transit route of a feed, which is a part of its layer. */
export const idsOf = (row: Row): Id[] => (row.kind === 'group' ? row.members!.map(({ id }) => id) : [row.id])

/** What moves when this row is dragged: the selected rows of its section if it is one of them, otherwise it alone. */
export function movingWith(rows: readonly VisibleRow[], id: Id, selected: ReadonlySet<Id>): Id[] {
  const dragged = rows.find(({ row }) => row.id === id)
  if (!dragged || dragged.row.kind === 'feedRoute') return []
  if (dragged.row.kind === 'group' || !selected.has(id)) return [id]
  return rows.filter(({ row, section }) => section === dragged.section && row.kind !== 'group' && selected.has(row.id)).map(({ row }) => row.id)
}

export interface Drop {
  /** What `moveItems` takes. */
  before: Id | null
  groupId?: Id
  /** Where the line is drawn: along this row's top or bottom edge. */
  line: { id: Id; edge: 'top' | 'bottom' }
}

interface Moving {
  ids: ReadonlySet<Id>
  section: SectionId
  hasGroup: boolean
  onlyFeatures: boolean
}
function describe(rows: readonly VisibleRow[], ids: readonly Id[]): Moving {
  const chosen = rows.filter(({ row }) => ids.includes(row.id))
  return {
    ids: new Set(ids),
    section: chosen[0]!.section,
    hasGroup: chosen.some(({ row }) => row.kind === 'group'),
    onlyFeatures: chosen.every(({ row }) => row.kind === 'feature'),
  }
}

/** The next thing in the project's order that is staying put, or null. */
const following = (project: Project, id: Id, moving: ReadonlySet<Id>): Id | null =>
  project.order.slice(project.order.indexOf(id) + 1).find((next) => !moving.has(next)) ?? null

const topRows = (sections: readonly Section[], section: SectionId) => sections.find(({ id }) => id === section)!.rows
const nextSibling = (siblings: readonly Row[], id: Id, moving: ReadonlySet<Id>): Id | null =>
  siblings.slice(siblings.findIndex((row) => row.id === id) + 1).find((row) => !moving.has(row.id))?.id ?? null

/**
 * Where a drop on a row would put things. `share` is how far down the row the pointer is, 0 to 1.
 * Null when they cannot go there.
 */
export function dropAt(project: Project, sections: readonly Section[], rows: readonly VisibleRow[], ids: readonly Id[], overId: Id, share: number): Drop | null {
  const moving = describe(rows, ids)
  let over = rows.find(({ row }) => row.id === overId)
  if (!over || moving.section === 'studyAreas' || over.section === 'studyAreas') return null
  // A group goes only between top-level rows.
  if (moving.hasGroup && over.parent) over = rows.find(({ row }) => row.id === over!.parent!.id)!
  // A feed's transit routes stay under it, so over them is below it.
  if (over.row.kind === 'feedRoute') {
    over = rows.find(({ row }) => row.id === over!.parent!.id)!
    share = 1
  }
  const { row, parent, section } = over
  if (moving.ids.has(row.id)) return null
  const sameSection = section === moving.section
  const mayJoin = !moving.hasGroup && (sameSection || moving.onlyFeatures)
  const upper = share < 0.5

  const into = (group: Row, before: Id | null, line: Drop['line']): Drop | null => (mayJoin ? { before, groupId: group.id, line } : null)
  const between = (before: Id | null, line: Drop['line']): Drop | null => (sameSection ? { before, line } : null)
  const last = (group: Row) => group.members!.at(-1)!.id

  if (parent) {
    if (upper) return into(parent, row.id, { id: row.id, edge: 'top' })
    if (row.id === last(parent)) return between(nextSibling(topRows(sections, section), parent.id, moving.ids), { id: row.id, edge: 'bottom' })
    return into(parent, following(project, row.id, moving.ids), { id: row.id, edge: 'bottom' })
  }
  const open = row.members && rows.some(({ parent: group }) => group?.id === row.id)
  if (row.kind === 'group' && !moving.hasGroup && share >= 0.25 && share <= 0.75) {
    return into(row, following(project, last(row), moving.ids), { id: open ? last(row) : row.id, edge: 'bottom' })
  }
  if (upper) return between(row.id, { id: row.id, edge: 'top' })
  if (open && row.kind === 'group' && !moving.hasGroup) return into(row, row.members![0]!.id, { id: row.members![0]!.id, edge: 'top' })
  return between(nextSibling(topRows(sections, section), row.id, moving.ids), { id: open ? last(row) : row.id, edge: 'bottom' })
}

/** One step up or down by keyboard. Stepping past the end of a group takes things out of it. */
export function stepMove(project: Project, sections: readonly Section[], rows: readonly VisibleRow[], ids: readonly Id[], step: -1 | 1): Omit<Drop, 'line'> | null {
  const moving = describe(rows, ids)
  const chosen = rows.filter(({ row }) => moving.ids.has(row.id))
  if (moving.section === 'studyAreas') return null
  const lead = chosen.at(step < 0 ? 0 : -1)!
  const top = topRows(sections, moving.section)
  const siblings = lead.parent ? lead.parent.members! : top
  const rest = step < 0 ? siblings.slice(0, siblings.findIndex(({ id }) => id === lead.row.id)) : siblings.slice(siblings.findIndex(({ id }) => id === lead.row.id) + 1)
  const neighbor = rest.filter(({ id }) => !moving.ids.has(id)).at(step < 0 ? -1 : 0)
  if (lead.parent) {
    const groupId = lead.parent.id
    if (!neighbor) return { before: step < 0 ? groupId : nextSibling(top, groupId, moving.ids) }
    return { before: step < 0 ? neighbor.id : following(project, neighbor.id, moving.ids), groupId }
  }
  if (!neighbor) return null
  return { before: step < 0 ? neighbor.id : nextSibling(top, neighbor.id, moving.ids) }
}
