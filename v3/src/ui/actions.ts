// What can be done to the selected things. The right-click menu, the ⋯ menu and the keyboard all come here.
import { CircleMinus, Combine, Copy, Eye, EyeOff, Group, Maximize, Pencil, Scissors, Trash2, Ungroup } from 'lucide-react'
import { nextName } from '../project/add.ts'
import { groupItems, removeItems, setHidden, ungroup } from '../project/arrange.ts'
import { newId } from '../project/create.ts'
import { duplicateItems } from '../project/duplicate.ts'
import { usedBy } from '../project/items.ts'
import { editable, handlesOf, isPath, mergePaths, mergePolygons, nearestOn, removeHandle, splitPath, type PathFeature } from '../project/shape.ts'
import type { Id, LngLat, PolygonFeature, Project } from '../project/types.ts'
import { store } from '../session.ts'
import { mapCommands, select, view, type Tool } from '../view.ts'
import type { MenuItem } from './controls/Menu.tsx'
import { groupOf, visibility } from './visibility.ts'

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

/** Hides them, or shows them when none of them can be seen. */
export function toggleHidden(ids: readonly Id[]): void {
  if (!ids.length) return
  const { hidden, targets } = visibility(store.get(), ids)
  store.edit(hidden ? 'Show' : 'Hide', (draft) => setHidden(draft, targets, !hidden))
}

function makeGroup(ids: readonly Id[]): void {
  const id = newId()
  store.edit('Group', (draft) => groupItems(draft, id, 'Group', ids))
  startRename(id)
}

/** Choosing the active tool again goes back to Select. */
export const chooseTool = (tool: Tool): void => view.set({ tool: view.get().tool === tool ? 'select' : tool })
/** For picking things in a list, which leaves drawing. Call before selecting: leaving a tool selects what it drew. */
export const leaveDrawing = (): void => view.set({ tool: 'select' })

/** How far a copy lands from its original, right and down. */
const COPY_PIXELS = 16
export function duplicate(ids: readonly Id[]): void {
  const project = store.get()
  if (!ids.length || !ids.every((id) => project.features[id] || project.transitRoutes[id])) return
  const [lng, lat] = view.get().pixel
  let made: Id[] = []
  store.edit('Duplicate', (draft) => { made = duplicateItems(draft, ids, [lng * COPY_PIXELS, -lat * COPY_PIXELS]) })
  select(made)
}

/** Removes the chosen point of a drawing, or null when there is none that can go. */
function pointRemoval(project: Project): (() => void) | null {
  const { handle, selected } = view.get()
  const shape = handle && editable(project, selected)
  // Undo can leave the chosen point pointing past the end.
  if (!shape || !handlesOf(shape).some(({ handle: h }) => h.index === handle.index && h.part === handle.part && h.ring === handle.ring)) return null
  const result = removeHandle(shape, handle)
  return result && (() => {
    store.edit('Delete point', (draft) => { draft.features[shape.id] = result })
    view.set({ handle: null })
  })
}

/** Delete and Backspace: the chosen point alone when there is one, else what is selected. */
export function deleteChosen(): void {
  if (view.get().handle) pointRemoval(store.get())?.()
  else deleteItems(view.get().selected)
}

/** "Colfax 2" beside "Colfax". */
function numberedName(project: Project, name: string): string {
  const word = name.replace(/ \d+$/, '')
  const next = nextName(project, word)
  return next === `${word} 1` ? `${word} 2` : next
}

/** Cuts the selected line in two at the chosen point, else nearest to where the menu was opened. */
function splitting(project: Project, ids: readonly Id[], spot: LngLat): (() => void) | null {
  const feature = ids.length === 1 ? project.features[ids[0]!] : undefined
  if (!isPath(feature) || usedBy(project).has(feature.id)) return null
  const { handle } = view.get()
  const cut = handle ? { segIndex: feature.type === 'route' ? feature.waypoints[handle.index]! : handle.index, t: 0 } : nearestOn(feature.path, spot)
  const pieces = splitPath(feature, cut, newId())
  return pieces && (() => {
    const [first, second] = pieces
    store.edit('Split', (draft) => {
      draft.features[first.id] = first
      draft.features[second.id] = { ...second, name: numberedName(draft, first.name) }
      draft.order.splice(draft.order.indexOf(first.id) + 1, 0, second.id)
    })
    select([first.id, second.id])
  })
}

/** Joins several lines, or several polygons, into the first one selected. */
function merging(project: Project, ids: readonly Id[]): (() => void) | null {
  const used = usedBy(project)
  const features = ids.map((id) => project.features[id])
  if (ids.length < 2 || ids.some((id) => used.has(id))) return null
  const paths = features.every(isPath)
  if (!paths && !features.every((feature) => feature?.type === 'polygon')) return null
  return () => {
    const merged = paths ? mergePaths(features as PathFeature[]) : mergePolygons(features as PolygonFeature[])
    const { id } = merged
    store.edit('Merge', (draft) => {
      draft.features[id] = merged
      removeItems(draft, ids.slice(1))
    })
    select([id])
  }
}

/** The menu for some selected things. `spot` is where on the map it was opened, if it was. */
export function itemMenu(ids: readonly Id[], spot: LngLat | null = null): MenuItem[] {
  const project = store.get()
  const whole = groupOf(project, ids)
  const named = ids.length === 1 ? ids[0]! : whole
  const { hidden } = visibility(project, ids)
  const copyable = ids.every((id) => project.features[id] || project.transitRoutes[id])
  const merge = merging(project, ids)
  const split = spot && splitting(project, ids, spot)
  const removePoint = pointRemoval(project)
  const items: (MenuItem | false | null)[] = [
    { label: 'Zoom to', icon: Maximize, onSelect: () => mapCommands.send({ do: 'fit', ids }) },
    !!named && { label: 'Rename', icon: Pencil, shortcut: 'F2', onSelect: () => startRename(named) },
    copyable && { label: 'Duplicate', icon: Copy, shortcut: 'Ctrl+D', onSelect: () => duplicate(ids) },
    !!merge && { label: 'Merge', icon: Combine, onSelect: merge },
    !!split && { label: 'Split here', icon: Scissors, onSelect: split },
    !!removePoint && { label: 'Delete point', icon: CircleMinus, shortcut: 'Del', onSelect: removePoint },
    !whole && groupable(project, ids) && { label: 'Group', icon: Group, onSelect: () => makeGroup(ids) },
    !!whole && { label: 'Ungroup', icon: Ungroup, onSelect: () => store.edit('Ungroup', (draft) => ungroup(draft, whole)) },
    { label: hidden ? 'Show' : 'Hide', icon: hidden ? Eye : EyeOff, shortcut: 'H', onSelect: () => toggleHidden(ids) },
    'line',
    { label: 'Delete', icon: Trash2, shortcut: removePoint ? undefined : 'Del', danger: true, onSelect: () => deleteItems(ids) },
  ]
  return items.filter((item) => !!item)
}
