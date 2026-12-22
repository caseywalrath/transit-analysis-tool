import { Download } from 'lucide-react'
import { useState } from 'react'
import type { ShapeFormat, Wanted } from '../data/writeFile.ts'
import type { FileShape } from '../engines/files/shapes.ts'
import { layerData } from '../layerData.ts'
import { itemOf, nameOf, visibleIds } from '../project/items.ts'
import { layerShapesOut, shapesOut } from '../project/shapesOut.ts'
import { library, store } from '../session.ts'
import { mapCommands, view } from '../view.ts'
import { run } from '../worker/run.ts'
import { MenuButton, type MenuItem } from './controls/Menu.tsx'
import { useProject, useView } from './hooks.ts'
import { shownTable } from './table/shownTable.ts'
import { warnings } from './warnings.ts'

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
  const shapes: FileShape[] = shapesOut(project, selected.length ? selected : project.order.filter((id) => visible.has(id)))
  for (const id of selected) {
    const layer = project.layers[id]
    const data = layer && await layerData(layer)
    if (data) shapes.push(...layerShapesOut(layer, data, picked))
  }
  const title = selected.length === 1 ? nameOf(itemOf(project, selected[0]!)!) : project.name
  await write({ format, shapes, title }, `${title}.${ending}`)
}

export function ExportMenu() {
  const selected = useView((current) => current.selected.length > 0)
  const tableOpen = useView((current) => current.tableOpen)
  const hasShapes = useProject((project) => Object.keys(project.features).length > 0)
  const hasLayers = useProject((project) => Object.keys(project.layers).length > 0)
  const [failed, setFailed] = useState(false)
  const attempt = (work: () => void | Promise<void>) => async () => {
    setFailed(false)
    try {
      await work()
    } catch {
      setFailed(true)
    }
  }
  const items: MenuItem[] = [
    { label: 'Project file', onSelect: attempt(saveProject) },
    { label: 'Map image', onSelect: attempt(savePicture) },
    ...(tableOpen && (hasShapes || hasLayers) ? [{ label: 'Table', onSelect: attempt(saveTable) }] : []),
    { heading: selected ? 'Selected' : 'Features and transit routes' },
    ...FORMATS.map(({ format, label, ending }) => ({ label, disabled: !selected && !hasShapes, onSelect: attempt(() => saveShapes(format, ending)) })),
  ]
  return (
    <>
      {failed && <span className="unsaved" role="status">{warnings.exportFailed}</span>}
      <MenuButton label="Export" kind="quiet" icon={Download} items={items} />
    </>
  )
}
