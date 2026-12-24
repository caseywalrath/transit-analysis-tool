import { Download } from 'lucide-react'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { Blocked, openInCosting } from '../costingTool.ts'
import type { ShapeFormat, Wanted } from '../data/writeFile.ts'
import type { FileShape } from '../engines/files/shapes.ts'
import { keysChosen, openedFeed, routeShown, stopShown } from '../feeds.ts'
import { layerData } from '../layerData.ts'
import { canRun, feedOut } from '../project/gtfsOut.ts'
import { itemOf, nameOf, visibleIds } from '../project/items.ts'
import { isFeed, isShapes } from '../project/routes.ts'
import { feedShapesOut, hasShapes, layerShapesOut, shapesOut } from '../project/shapesOut.ts'
import type { FeedDetails, Id, Project, TransitRoute } from '../project/types.ts'
import { library, store } from '../session.ts'
import { mapCommands, view } from '../view.ts'
import { run } from '../worker/run.ts'
import { MenuButton, type MenuItem } from './controls/Menu.tsx'
import { GtfsDialog } from './GtfsDialog.tsx'
import { useFeeds, useProject, useView } from './hooks.ts'
import { printing, printMap, printSheets } from './print/printing.ts'
import { shownTable } from './table/shownTable.ts'
import { routeNames, warnings } from './warnings.ts'

const FORMATS: { format: ShapeFormat; label: string; ending: string }[] = [
  { format: 'geojson', label: 'GeoJSON', ending: 'geojson' },
  { format: 'csv', label: 'CSV', ending: 'csv' },
  { format: 'kml', label: 'KML', ending: 'kml' },
  { format: 'shapefile', label: 'Shapefile', ending: 'zip' },
]

function save(data: Blob, name: string): void {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: name.replace(/[\\/:*?"<>|]+/g, '-') })
  link.click()
  // The browser may still be reading it.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
const write = async (wanted: Wanted, name: string) => save(await run('writeFile', wanted), name)

async function saveProject(): Promise<void> {
  const project = store.get()
  const files = await Promise.all(Object.keys(project.files).map(async (id) => ({ id, data: await library.readFile(id) })))
  // One that is missing keeps nobody from saving the rest.
  await write({ format: 'project', project, files: files.flatMap(({ id, data }) => (data ? [{ id, data }] : [])) }, `${project.name}.transitproject`)
}
async function savePicture(): Promise<void> {
  const picture = await new Promise<Blob | null>((give) => mapCommands.send({ do: 'picture', give }))
  if (!picture) throw new Error('No picture')
  save(picture, `${store.get().name}.png`)
}
function saveTable(): void {
  const { name, csv } = shownTable.current!()
  if (!csv) throw new Error('Nothing in the table')
  save(new Blob(['\uFEFF', csv], { type: 'text/csv' }), `${name}.csv`)
}

/** What is selected, or every feature and transit route that shows. */
async function saveShapes(format: ShapeFormat, ending: string): Promise<void> {
  const project = store.get()
  const { selected, shapes: picked } = view.get()
  const visible = visibleIds(project)
  const shapes: FileShape[] = shapesOut(project, selected.length ? selected : project.order.filter((id) => visible.has(id)), {
    route: (key) => { const route = routeShown(project, key); return route ? route.number || route.name : '' }, stop: (key) => stopShown(project, key)?.name ?? '',
  })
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

const saveFeed = (details: FeedDetails, routes: readonly TransitRoute[]) => write({ format: 'gtfs', feed: feedOut(store.get(), routes, details) }, `${store.get().name} GTFS.zip`)
/** The transit routes among what is selected, or every one that shows. */
function routesOut(project: Project, selected: readonly Id[]): TransitRoute[] {
  const visible = visibleIds(project)
  return (selected.length ? project.order.filter((id) => selected.includes(id)) : project.order.filter((id) => visible.has(id))).flatMap((id) => project.transitRoutes[id] ?? [])
}

/** The transit routes that sheets are of: those selected, one by one or with their feed, or without a selection every drawn one that shows. */
function sheetKeys(project: Project, selected: readonly Id[], shapes: readonly number[]): string[] {
  if (!selected.length) return routesOut(project, selected).map(({ id }) => id)
  return keysChosen(project, selected, shapes).filter((key) => routeShown(project, key))
}

export function ExportMenu() {
  const chosen = useView((current) => current.selected)
  const selected = chosen.length > 0
  const shapes = useView((current) => current.shapes)
  const project = useProject((current) => current)
  const { opened } = useFeeds()
  const sheets = useMemo(() => sheetKeys(project, chosen, shapes), [project, chosen, shapes, opened])
  const tableOpen = useView((current) => current.tableOpen)
  const hasFeatures = useProject((project) => Object.keys(project.features).length > 0)
  const isWritable = useProject((project) => (selected ? hasShapes(project, chosen) : hasFeatures))
  const hasLayers = useProject((project) => Object.keys(project.layers).length > 0)
  const hasRoutes = useProject((project) => routesOut(project, chosen).length > 0)
  const canCost = useProject((project) => routesOut(project, chosen).some((route) => canRun(project, route)))
  const [failed, setFailed] = useState('')
  const notPrinted = useSyncExternalStore(printing.subscribe, () => printing.get().failed)
  const [feedOpen, setFeedOpen] = useState(false)
  const attempt = (work: () => void | Promise<void>) => async () => {
    setFailed('')
    printing.set({ failed: false })
    try {
      await work()
    } catch (error) {
      setFailed(error instanceof Blocked ? warnings.tabBlocked : warnings.exportFailed)
    }
  }
  const sendToCosting = async () => {
    const project = store.get()
    const routes = routesOut(project, chosen)
    const running = routes.filter((route) => canRun(project, route))
    await openInCosting(project, running)
    if (running.length < routes.length) setFailed(warnings.cannotRun(routeNames(routes.filter((route) => !running.includes(route)))))
  }
  const items: MenuItem[] = [
    { label: 'Project file', onSelect: attempt(saveProject) },
    { label: 'Map image', onSelect: attempt(savePicture) },
    { label: 'Print or PDF', shortcut: 'Ctrl+P', onSelect: () => void printMap() },
    ...(sheets.length ? [{ label: 'Route sheets', onSelect: () => void printSheets(sheets) }] : []),
    ...(tableOpen && (hasFeatures || hasLayers) ? [{ label: 'Table', onSelect: attempt(saveTable) }] : []),
    { heading: selected ? 'Selected' : 'Features and transit routes' },
    ...FORMATS.map(({ format, label, ending }) => ({ label, disabled: !isWritable, onSelect: attempt(() => saveShapes(format, ending)) })),
    ...(hasRoutes ? [{ label: 'GTFS', onSelect: () => setFeedOpen(true) }] : []),
    ...(canCost ? [{ label: 'Costing tool', onSelect: attempt(sendToCosting) }] : []),
  ]
  return (
    <>
      {(failed || notPrinted) && <span className="unsaved" role="status">{failed || warnings.exportFailed}</span>}
      <MenuButton label="Export" kind="quiet" icon={Download} items={items} />
      {feedOpen && <GtfsDialog routes={routesOut(store.get(), chosen)} onSave={(details, routes) => void attempt(() => saveFeed(details, routes))()} onClose={() => setFeedOpen(false)} />}
    </>
  )
}
