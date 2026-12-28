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
/** Whether these can be on the map and one of their legends is not. */
export const canOpenLegends = (ids: readonly Id[], project = store.get()): boolean => ids.every((id) => showsOnMap(project, id)) && !ids.every(legendsNow(project))
/** Closes those that show only because they were selected. */
function dismiss(ids: readonly Id[]): void {
  const { legendOf } = view.get()
  if (!legendOf) view.set({ legendOf: [] })
  else if (legendOf.some((id) => ids.includes(id))) view.set({ legendOf: legendOf.filter((id) => !ids.includes(id)) })
}
/** They stay open until someone closes them, beside those that are open now. */
export function openLegends(ids: readonly Id[]): void {
  before = view.get().selected
  setKept(ids, true)
}
export function closeLegends(ids: readonly Id[]): void {
  dismiss(ids)
  setKept(ids, false)
}
function setKept(ids: readonly Id[], keeps: boolean): void {
  const all = ids.filter((id) => !!(store.get().results[id] ?? store.get().layers[id])?.keepsLegend !== keeps)
  if (all.length) store.edit(keeps ? 'Open legend' : 'Close legend', ({ results, layers }) => {
    for (const id of all) {
      const item = results[id] ?? layers[id]!
      if (keeps) item.keepsLegend = true
      else delete item.keepsLegend
    }
  })
}

let before = view.get().selected
const follow = () => {
  const { selected, menu } = view.get()
  // A right-click selects too. Its menu is about the legends that were open before, so they change once it closes.
  if (selected === before || menu) return
  before = selected
  const { results, layers } = store.get()
  const last = selected.filter((id) => results[id] || layers[id])
  if (last.length) view.set({ legendOf: last })
}
// The menu opens right after the selection, in the same step.
view.subscribe(() => { if (view.get().selected !== before) queueMicrotask(follow) })
let project = store.get().id
store.subscribe(() => {
  if (store.get().id === project) return
  project = store.get().id
  view.set({ legendOf: null })
})
