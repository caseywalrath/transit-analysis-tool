// Writing files, and how that goes, which the Export button shows wherever it was started.
import { Blocked, openInCosting } from '../costingTool.ts'
import type { ShapeFormat, Wanted } from '../data/writeFile.ts'
import type { FileShape } from '../engines/files/shapes.ts'
import { keysChosen, openedFeed, routeShown, stopShown } from '../feeds.ts'
import { layerData } from '../layerData.ts'
import { canRun, feedOut } from '../project/gtfsOut.ts'
import { itemOf, nameOf, visibleIds } from '../project/items.ts'
import { isFeed, isShapes } from '../project/routes.ts'
import { feedShapesOut, layerShapesOut, shapesOut } from '../project/shapesOut.ts'
import type { FeedDetails, Id, Project, TransitRoute } from '../project/types.ts'
import { library, store } from '../session.ts'
import { stepsOut } from '../timeline.ts'
import { createStore, mapCommands, view } from '../view.ts'
import { run } from '../worker/run.ts'
import { printing } from './print/printing.ts'
import { save, saveCsv } from './save.ts'
import { shownTable } from './table/shownTable.ts'
import { routeNames, warnings } from './warnings.ts'

export const FORMATS: { format: ShapeFormat; label: string; ending: string }[] = [
  { format: 'geojson', label: 'GeoJSON', ending: 'geojson' },
  { format: 'csv', label: 'CSV', ending: 'csv' },
  { format: 'kml', label: 'KML', ending: 'kml' },
  { format: 'shapefile', label: 'Shapefile', ending: 'zip' },
]

const write = async (wanted: Wanted, name: string) => save(await run('writeFile', wanted), name)

export async function saveProject(project: Project = store.get(), name = project.name): Promise<void> {
  const files = await Promise.all(Object.keys(project.files).map(async (id) => ({ id, data: await library.readFile(id) })))
  // One that is missing keeps nobody from saving the rest.
  await write({ format: 'project', project, files: files.flatMap(({ id, data }) => (data ? [{ id, data }] : [])) }, `${name}.transitproject`)
}
export async function savePicture(): Promise<void> {
  const picture = await new Promise<Blob | null>((give) => mapCommands.send({ do: 'picture', give }))
  if (!picture) throw new Error('No picture')
  save(picture, `${store.get().name}.png`)
}
export function saveTable(): void {
  const { name, csv } = shownTable.current!()
  if (!csv) throw new Error('Nothing in the table')
  saveCsv(name, csv)
}

/** What is selected, or every feature and transit route that shows. */
export async function saveShapes(format: ShapeFormat, ending: string): Promise<void> {
  const project = store.get()
  const { selected, shapes: picked } = view.get()
  const visible = visibleIds(project)
  const shapes: FileShape[] = shapesOut(project, selected.length ? selected : project.order.filter((id) => visible.has(id)), {
    route: (key) => { const route = routeShown(project, key); return route ? route.number || route.name : '' }, stop: (key) => stopShown(project, key)?.name ?? '',
  })
  shapes.push(...selected.flatMap(stepsOut))
  for (const id of selected) {
    const layer = project.layers[id]
    if (!layer) continue
    const data = await layerData(layer)
    if (data && isShapes(layer)) shapes.push(...layerShapesOut(layer, data, picked))
    else if (data && isFeed(layer)) shapes.push(...feedShapesOut(layer, openedFeed(layer)!, picked))
  }
  if (!shapes.length) throw new Error('Nothing to write')
  const title = selected.length === 1 ? nameOf(itemOf(project, selected[0]!)!) : project.name
  await write({ format, shapes, title }, `${title}.${ending}`)
}

export const saveFeed = (details: FeedDetails, routes: readonly TransitRoute[]) => write({ format: 'gtfs', feed: feedOut(store.get(), routes, details) }, `${store.get().name} GTFS.zip`)
/** The transit routes among what is selected, or every one that shows. */
export function routesOut(project: Project, selected: readonly Id[]): TransitRoute[] {
  const visible = visibleIds(project)
  return (selected.length ? project.order.filter((id) => selected.includes(id)) : project.order.filter((id) => visible.has(id))).flatMap((id) => project.transitRoutes[id] ?? [])
}

/** The transit routes that sheets are of: those selected, one by one or with their feed, or without a selection every drawn one that shows. */
export function sheetKeys(project: Project, selected: readonly Id[], shapes: readonly number[]): string[] {
  if (!selected.length) return routesOut(project, selected).map(({ id }) => id)
  return keysChosen(project, selected, shapes).filter((key) => routeShown(project, key))
}

export interface Exporting {
  /** Shown on the button: a file that takes a moment, and for a moment that it is done. */
  saving: 'busy' | 'done' | null
  failed: string
  /** Whether the choices for a timetable are open. */
  feedOpen: boolean
}
export const exporting = createStore<Exporting>({ saving: null, failed: '', feedOpen: false })

/** One quicker than this shows no progress. */
const BUSY_MS = 400
const DONE_MS = 1200
let timer: ReturnType<typeof setTimeout> | undefined
function show(now: Exporting['saving'], next: Exporting['saving'], ms: number): void {
  clearTimeout(timer)
  exporting.set({ saving: now })
  timer = setTimeout(() => exporting.set({ saving: next }), ms)
}
/** Does some work and says when it fails. */
export async function attempt(work: () => void | Promise<void>): Promise<void> {
  exporting.set({ failed: '' })
  printing.set({ failed: false })
  try {
    await work()
  } catch (error) {
    exporting.set({ failed: error instanceof Blocked ? warnings.tabBlocked : warnings.exportFailed })
  }
}
/** The same for a file, with its progress. */
export const saveAs = (work: () => void | Promise<void>): Promise<void> => attempt(async () => {
  show(null, 'busy', BUSY_MS)
  try {
    await work()
    show('done', null, DONE_MS)
  } catch (error) {
    show(null, null, 0)
    throw error
  }
})
/** The transit routes selected, or all that show, to the costing tool. */
export async function sendToCosting(): Promise<void> {
  const project = store.get()
  const routes = routesOut(project, view.get().selected)
  const running = routes.filter((route) => canRun(project, route))
  await openInCosting(project, running)
  if (running.length < routes.length) exporting.set({ failed: warnings.cannotRun(routeNames(routes.filter((route) => !running.includes(route)))) })
}
