import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { itemOf } from '../project/items.ts'
import { store } from '../session.ts'
import { view } from '../view.ts'
import { itemMenu, streetMenu } from './actions.ts'
import { AddPanel, useAdding } from './add/AddPanel.tsx'
import { DropArea } from './add/DropArea.tsx'
import { Menu } from './controls/Menu.tsx'
import { Details } from './details/Details.tsx'
import { SettingsPanel } from './details/SettingsPanel.tsx'
import { Header } from './Header.tsx'
import { useMedia, useProject, useView } from './hooks.ts'
import { Legend } from './Legend.tsx'
import { ProjectList } from './list/ProjectList.tsx'
import { MapControls } from './MapControls.tsx'
import { QuestionHost } from './Question.tsx'
import { handleShortcut } from './shortcuts.ts'
import { SourcesDialog } from './SourcesDialog.tsx'
import { clampHeight, savedHeight, TableArea } from './TableArea.tsx'
import { DrawingBar } from './toolbar/DrawingBar.tsx'
import { Toolbar } from './toolbar/Toolbar.tsx'

/** Undo, redo and deleting can take away what the view points at. */
function dropMissing(): void {
  const project = store.get()
  const { selected, shapes, renaming, hover } = view.get()
  const kept = selected.filter((id) => itemOf(project, id))
  view.set({
    selected: kept.length === selected.length ? selected : kept,
    // They are of the selected layer.
    shapes: kept.length === selected.length || !shapes.length ? shapes : [],
    renaming: renaming && itemOf(project, renaming) ? renaming : null,
    hover: hover && itemOf(project, hover) ? hover : null,
  })
}

/** The app frame. `mountMap` draws the map into the element it is given and returns how to take it out. */
export function App({ mountMap }: { mountMap: (element: HTMLElement) => () => void }) {
  const selected = useView((current) => current.selected)
  const settingsOpen = useView((current) => current.settingsOpen && current.tool === 'select')
  const sourcesOpen = useView((current) => current.sourcesOpen)
  const listOpen = useView((current) => current.listOpen)
  const tableOpen = useView((current) => current.tableOpen)
  const menu = useView((current) => current.menu)
  const street = useView((current) => current.street)
  const isAdding = useAdding(({ step }) => step !== 'closed')
  const hasRows = useProject((project) => Object.keys(project.features).length + Object.keys(project.transitRoutes).length + Object.keys(project.layers).length > 0)
  const narrow = useMedia('(max-width: 859px)')
  const map = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLElement>(null)
  const details = useRef<HTMLElement>(null)
  const [stageHeight, setStageHeight] = useState(0)
  const [wanted, setWanted] = useState(savedHeight)

  const panel = isAdding ? 'add' : settingsOpen ? 'settings' : selected.length ? 'selection' : null
  const table = tableOpen && hasRows
  const height = clampHeight(wanted, stageHeight)

  useLayoutEffect(() => view.set({ listOpen: matchMedia('(min-width: 1100px)').matches }), [])
  useEffect(() => mountMap(map.current!), [])
  useEffect(() => store.subscribe(dropMissing), [])
  useEffect(() => {
    addEventListener('keydown', handleShortcut)
    return () => removeEventListener('keydown', handleShortcut)
  }, [])
  useLayoutEffect(() => {
    const resized = new ResizeObserver(() => setStageHeight(stage.current!.clientHeight))
    resized.observe(stage.current!)
    return () => resized.disconnect()
  }, [])
  useLayoutEffect(() => {
    const right = narrow ? 0 : details.current?.offsetWidth ?? 0
    const bottom = narrow || !table ? 0 : height
    const { covered } = view.get()
    if (covered.right !== right || covered.bottom !== bottom) view.set({ covered: { right, bottom } })
  }, [narrow, panel, table, height])

  return (
    <div className="app">
      <Header />
      <main className="workspace">
        <aside id="list" className="side" aria-label="List" hidden={!listOpen}>
          <ProjectList />
        </aside>
        <section ref={stage} className="stage" data-details={panel ? '' : undefined} style={{ '--table-height': table ? `${height}px` : '0px' } as React.CSSProperties}>
          <button type="button" className="list-handle" aria-label={listOpen ? 'Hide list' : 'Show list'} aria-controls="list" aria-expanded={listOpen} onClick={() => view.set({ listOpen: !listOpen })}>
            {listOpen ? <ChevronLeft size={12} strokeWidth={2} aria-hidden /> : <ChevronRight size={12} strokeWidth={2} aria-hidden />}
          </button>
          <div ref={map} className="map" />
          <div className="toolbars">
            <Toolbar />
            <DrawingBar />
          </div>
          {panel && (
            <aside ref={details} className="details" aria-label="Details">
              {panel === 'add' ? <AddPanel /> : panel === 'settings' ? <SettingsPanel /> : <Details ids={selected} />}
            </aside>
          )}
          {table && <TableArea height={height} max={clampHeight(Infinity, stageHeight)} onResize={(next) => setWanted(clampHeight(next, stageHeight))} />}
          {hasRows && (
            <button type="button" className="table-button" aria-expanded={table} onClick={() => view.set({ tableOpen: !tableOpen })}>
              Table
              {table ? <ChevronDown size={14} strokeWidth={2} aria-hidden /> : <ChevronUp size={14} strokeWidth={2} aria-hidden />}
            </button>
          )}
          <Legend />
          <MapControls />
        </section>
      </main>
      {menu && selected.length > 0 && <Menu items={street ? streetMenu(street) : itemMenu(selected, view.get().spot)} at={menu} label="Actions" onClose={() => view.set({ menu: null, spot: null, street: null })} />}
      {sourcesOpen && <SourcesDialog />}
      <DropArea />
      <QuestionHost />
    </div>
  )
}
