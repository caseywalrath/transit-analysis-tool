// What can be done to the selected things. The right-click menu, the ⋯ menu and the keyboard all come here.
import { Eye, EyeOff, Group, Maximize, Pencil, Trash2, Ungroup } from 'lucide-react'
import { groupItems, removeItems, setHidden, ungroup } from '../project/arrange.ts'
import { newId } from '../project/create.ts'
import { itemOf, membersOf, usedBy } from '../project/items.ts'
import type { Id, Project } from '../project/types.ts'
import { store } from '../session.ts'
import { mapCommands, select, view } from '../view.ts'
import type { MenuItem } from './controls/Menu.tsx'

export const groupIdOf = (project: Project, id: Id): Id | undefined => (project.features[id] ?? project.transitRoutes[id])?.groupId

/** The group whose members are exactly these, if there is one. */
export function groupOf(project: Project, ids: readonly Id[]): Id | null {
  const groupId = ids[0] === undefined ? undefined : groupIdOf(project, ids[0])
  if (!groupId) return null
  const members = membersOf(project, groupId)
  const chosen = new Set(ids)
  return members.length === chosen.size && members.every((id) => chosen.has(id)) ? groupId : null
}

const groupable = (project: Project, ids: readonly Id[]) => ids.length > 1 && ids.every((id) => project.features[id] || project.transitRoutes[id])

/** Starts renaming in the list. A drawing or stop of a transit route has no row, so its name field in the details is used. */
export function startRename(id: Id): void {
  if (usedBy(store.get()).has(id)) document.querySelector<HTMLInputElement>('.details-name input')?.focus()
  else view.set({ renaming: id, listOpen: true, menu: null })
}

export function deleteItems(ids: readonly Id[]): void {
  if (!ids.length) return
  store.edit('Delete', (draft) => removeItems(draft, ids))
  select([])
}

/** Hides them, or shows them when all are hidden already. A whole group is hidden as the group. */
export function toggleHidden(ids: readonly Id[]): void {
  if (!ids.length) return
  const project = store.get()
  const whole = ids.length > 1 ? groupOf(project, ids) : null
  const targets = whole ? [whole] : ids
  const hide = targets.some((id) => !itemOf(project, id)?.hidden)
  store.edit(hide ? 'Hide' : 'Show', (draft) => setHidden(draft, targets, hide))
}

function makeGroup(ids: readonly Id[]): void {
  const id = newId()
  store.edit('Group', (draft) => groupItems(draft, id, 'Group', ids))
  startRename(id)
}

/** The menu for some selected things. */
export function itemMenu(ids: readonly Id[]): MenuItem[] {
  const project = store.get()
  const whole = groupOf(project, ids)
  const named = ids.length === 1 ? ids[0]! : whole
  const hidden = ids.every((id) => itemOf(project, id)?.hidden) || (whole !== null && !!project.groups[whole]?.hidden)
  const items: (MenuItem | false)[] = [
    { label: 'Zoom to', icon: Maximize, onSelect: () => mapCommands.send({ do: 'fit', ids }) },
    !!named && { label: 'Rename', icon: Pencil, shortcut: 'F2', onSelect: () => startRename(named) },
    !whole && groupable(project, ids) && { label: 'Group', icon: Group, onSelect: () => makeGroup(ids) },
    !!whole && { label: 'Ungroup', icon: Ungroup, onSelect: () => store.edit('Ungroup', (draft) => ungroup(draft, whole)) },
    { label: hidden ? 'Show' : 'Hide', icon: hidden ? Eye : EyeOff, shortcut: 'H', onSelect: () => toggleHidden(ids) },
    'line',
    { label: 'Delete', icon: Trash2, shortcut: 'Del', danger: true, onSelect: () => deleteItems(ids) },
  ]
  return items.filter((item) => item !== false)
}
