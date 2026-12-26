// Which legends show: that of the result or layer last selected, and those that someone keeps open.
import { isDrawn } from './analyses/looks.ts'
import { resultHidden } from './project/studyAreas.ts'
import type { Id, Project } from './project/types.ts'
import { store } from './session.ts'
import { view } from './view.ts'

const showsOnMap = (project: Project, id: Id): boolean => {
  const [result, layer] = [project.results[id], project.layers[id]]
  return result ? !!result.output && isDrawn(result) && !resultHidden(project, result) : !!layer && !layer.hidden
}
/** `last` are those last selected, null until there are any, or empty once they were closed. */
export function legendsOpen(project: Project, last: readonly Id[] | null): (id: Id) => boolean {
  // Before anything is selected, the highest one speaks for the map.
  const shown = last && (!last.length || last.some((id) => showsOnMap(project, id))) ? last : [project.order.find((id) => showsOnMap(project, id))]
  return (id) => shown.includes(id) || !!(project.results[id] ?? project.layers[id])?.keepsLegend
}
/** Whether a legend shows, as it is now. */
export const legendsNow = (project = store.get()) => legendsOpen(project, view.get().legendOf)
/** Closes those that show only because they were selected. */
function dismiss(ids: readonly Id[]): void {
  const { legendOf } = view.get()
  if (!legendOf) view.set({ legendOf: [] })
  else if (legendOf.some((id) => ids.includes(id))) view.set({ legendOf: legendOf.filter((id) => !ids.includes(id)) })
}
export function keepLegends(ids: readonly Id[], keeps: boolean): void {
  if (!keeps) dismiss(ids)
  const all = ids.filter((id) => !!(store.get().results[id] ?? store.get().layers[id])?.keepsLegend !== keeps)
  if (all.length) store.edit(keeps ? 'Keep legend open' : 'Close legend', ({ results, layers }) => {
    for (const id of all) {
      const item = results[id] ?? layers[id]!
      if (keeps) item.keepsLegend = true
      else delete item.keepsLegend
    }
  })
}
export const closeLegends = (ids: readonly Id[]): void => keepLegends(ids, false)

let before = view.get().selected
view.subscribe(() => {
  const { selected } = view.get()
  if (selected === before) return
  before = selected
  const { results, layers } = store.get()
  const last = selected.filter((id) => results[id] || layers[id])
  if (last.length) view.set({ legendOf: last })
})
let project = store.get().id
store.subscribe(() => {
  if (store.get().id === project) return
  project = store.get().id
  view.set({ legendOf: null })
})
