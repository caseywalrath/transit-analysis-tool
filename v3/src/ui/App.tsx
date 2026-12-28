import { areaState } from '../areaState.ts'
import { AnalysisSetup } from './results/AnalysisSetup.tsx'
import { StudyAreas } from './StudyAreas.tsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { costingLink, linkState } from '../costingLink.ts'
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
import { useMedia, useMoment, useProject, useStore, useView } from './hooks.ts'
import { Legend } from './Legend.tsx'
import { LinkDrawer } from './link/LinkDrawer.tsx'
import { linking } from './link/linking.ts'
import { ProjectList } from './list/ProjectList.tsx'
import { MapControls } from './MapControls.tsx'
import { Present } from './Present.tsx'
import { PrintHost } from './print/Print.tsx'
import { QuestionHost } from './Question.tsx'
import { handleShortcut } from './shortcuts.ts'
import { SourcesDialog } from './SourcesDialog.tsx'
import { BAR, clampHeight, savedHeight, TableArea } from './TableArea.tsx'
import { OverTimeline, useOver } from './OverTimeline.tsx'
import { ReplayBar, usePlayable } from './ReplayBar.tsx'
import { Timeline } from './Timeline.tsx'
import { DrawingBar } from './toolbar/DrawingBar.tsx'
import { PanelResize, usePanelWidth } from './PanelResize.tsx'
import { useBack } from './back.ts'
import { BackupOffer } from './BackupOffer.tsx'
import { Toolbar } from './toolbar/Toolbar.tsx'

/** Around the timeline. */
const GAP = 12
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
  const projectId = useProject(p => p.id)
  const settingsOpen = useView((current) => current.settingsOpen && current.tool === 'select')
  const linkOpen = useView((current) => current.linkOpen && current.tool === 'select')
  // While a pair is being opened, the project before it may have none.
  const isLinking = useStore(linking).step !== 'idle'
  const known = useStore(costingLink)
  const isLinked = useProject((project) => !!linkState(project, known))
  const sourcesOpen = useView((current) => current.sourcesOpen)
  const listOpen = useView((current) => current.listOpen)
  const tableOpen = useView((current) => current.tableOpen)
  const presenting = useView((current) => current.presenting)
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
  const [timelineHeight, setTimelineHeight] = useState(0)
  const [hasTimes, hasPeriods, hasReplay] = [!!useMoment(), !!useOver(), !!usePlayable()]
  const hasTimeline = hasTimes || hasPeriods || hasReplay

  const { setup } = useStore(areaState)
  const drawing = useView(current => current.tool !== 'select')
  useEffect(() => {
    if (setup && (drawing || settingsOpen || isAdding || linkOpen || presenting)) areaState.set({ setup: null })
  }, [setup, drawing, settingsOpen, isAdding, linkOpen, presenting])
  const panel = setup ? 'setup' : isAdding ? 'add' : settingsOpen ? 'settings' : linkOpen && (isLinked || isLinking) ? 'link' : selected.length ? 'selection' : null
  const table = tableOpen && hasRows
  const [panelWidth, setPanelWidth] = usePanelWidth()
  // From a hexagon or a transit route of a feed to the whole.
  useBack(() => view.set({ shapes: [] }), useView((current) => current.selected.length === 1 && current.shapes.length > 0))
  // The timeline takes its place from what the table can grow to, so that some of the map always shows.
  const room = stageHeight - (hasTimeline && timelineHeight ? timelineHeight + GAP : 0)
  const height = clampHeight(wanted, room)
  // Its tabs stay in sight.
  const tableHeight = !hasRows || presenting ? 0 : table ? height : BAR

  /** How far from the bottom of the map nothing lies over it. */
  const floor = tableHeight + (hasTimeline && timelineHeight ? timelineHeight + GAP : 0)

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
    const { covered } = view.get()
    if (covered.right !== right || covered.bottom !== floor) view.set({ covered: { right, bottom: floor } })
  }, [narrow, panel, presenting, floor, panelWidth])

  return (
    // While presenting, the rest is there but hidden, so that everything is as it was afterward.
    <div className="app" data-presenting={presenting || undefined}>
      <Header />
      <StudyAreas key={projectId} />
      <main className="workspace">
        <aside id="list" className="side" aria-label="List" hidden={!listOpen}>
          <ProjectList />
        </aside>
        <section ref={stage} className="stage" data-details={panel ? '' : undefined} style={{ '--table-height': `${tableHeight}px`, '--floor': `${floor}px` } as React.CSSProperties}>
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
              {setup ? <AnalysisSetup key={setup} kind={setup} /> : panel === 'add' ? <AddPanel /> : panel === 'settings' ? <SettingsPanel /> : panel === 'link' ? <LinkDrawer /> : <Details ids={selected} />}
            </aside>
          )}
          {panel && <PanelResize width={panelWidth} onResize={setPanelWidth} />}
          {hasRows && <TableArea isOpen={table} height={height} max={clampHeight(Infinity, room)} onResize={(next) => setWanted(clampHeight(next, room))} />}
          {hasTimes && <Timeline onHeight={setTimelineHeight} />}
          {hasPeriods && <OverTimeline onHeight={setTimelineHeight} />}
          {hasReplay && <ReplayBar onHeight={setTimelineHeight} />}
          <Legend />
          <MapControls />
          {presenting && <Present />}
        </section>
      </main>
      {menu && selected.length > 0 && <Menu items={street ? streetMenu(street) : itemMenu(selected, view.get().spot)} at={menu} label="Actions" onClose={() => view.set({ menu: null, spot: null, street: null })} />}
      {sourcesOpen && <SourcesDialog />}
      {!presenting && <DropArea />}
      <QuestionHost />
      <BackupOffer />
      <PrintHost />
    </div>
  )
}
