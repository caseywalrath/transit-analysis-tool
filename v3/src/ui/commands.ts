// Everything that the menus and buttons at the edges of the app do. They and Search read it from here, so that none can be missing from Search.
import { BusFront, Download, FilePlus2, FileUp, FolderOpen, Layers, Link2, MapPin, Moon, MousePointer2, Pentagon, Presentation, Printer, Route, Ruler, Settings, Slash, Square, SquareDashed, Sun, Type, type LucideIcon } from 'lucide-react'
import { addArea } from '../areaState.ts'
import { baseMapFor, baseMaps } from '../baseMaps.ts'
import { costingLink, linkState } from '../costingLink.ts'
import { drawSettings, setDrawSettings } from '../drawSettings.ts'
import { canRun } from '../project/gtfsOut.ts'
import type { NetworkView } from '../project/mapInteraction.ts'
import { PLACES } from '../project/places.ts'
import { hasRoutes } from '../project/routes.ts'
import { hasShapes } from '../project/shapesOut.ts'
import type { Project } from '../project/types.ts'
import { store } from '../session.ts'
import { setTheme, theme } from '../theme.ts'
import { view, type Tool } from '../view.ts'
import { leaveDrawing } from './actions.ts'
import { chooseFiles, openPanel, stopAdding } from './add/adding.ts'
import { choosePlace } from './add/places.ts'
import type { MenuItem } from './controls/Menu.tsx'
import { attempt, exporting, FORMATS, routesOut, saveAs, savePicture, saveProject, saveShapes, saveTable, sendToCosting, sheetKeys } from './exporting.ts'
import { setLinkOpen } from './link/linking.ts'
import { startPresenting } from './presenting.ts'
import { printMap, printSheets } from './print/printing.ts'
import { createProject } from './projects.ts'
import { noteUse } from './search/used.ts'

/** Where a command is: the menu or the group of buttons. */
export type Place = 'project' | 'add' | 'places' | 'draw' | 'export' | 'header' | 'network' | 'baseMap'
export interface Command {
  id: string
  /** As its menu has it. */
  label: string
  place: Place
  /** In Search, where the label alone does not say enough. */
  name?: string
  /** In Search, the menu that it is in. */
  part?: string
  icon: LucideIcon
  shortcut?: string
  /** Shown on hover. */
  about?: string
  checked?: boolean
  disabled?: boolean
  run: () => void
}

export const TOOLS: { tool: Tool; label: string; key: string; icon: LucideIcon }[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { tool: 'point', label: 'Point', key: 'S', icon: MapPin },
  { tool: 'line', label: 'Line', key: 'L', icon: Slash },
  { tool: 'polygon', label: 'Polygon', key: 'P', icon: Pentagon },
  { tool: 'text', label: 'Text', key: 'T', icon: Type },
  { tool: 'measure', label: 'Measure', key: 'M', icon: Ruler },
]
const NETWORK_VIEWS: { value: NetworkView; label: string }[] = [
  { value: 'all', label: 'All routes' },
  { value: 'existing', label: 'Existing' },
  { value: 'proposed', label: 'Proposed' },
  { value: 'changes', label: 'Changes' },
]

function startTool(tool: Tool): void {
  stopAdding()
  view.set({ tool })
}
/** Starts the Line tool, for a transit route or for a plain line. */
export function drawLine(transit: boolean): void {
  setDrawSettings({ transit })
  startTool('line')
}
/** Starts the Polygon tool, for a microtransit zone or for a plain polygon. */
export function drawPolygon(zone: boolean): void {
  drawSettings.set({ zone })
  startTool('polygon')
}
/** Settings show only with Select, and leaving a tool may select what it drew, which closes them. */
export function toggleSettings(isOpen: boolean): void {
  leaveDrawing()
  stopAdding()
  view.set({ settingsOpen: isOpen, linkOpen: false, menu: null })
}

function exportsNow(project: Project): Command[] {
  const { selected, shapes, tableOpen } = view.get()
  const isAny = selected.length > 0
  const hasFeatures = Object.keys(project.features).length > 0
  const routes = routesOut(project, selected)
  const sheets = sheetKeys(project, selected, shapes)
  const cannotWrite = !(isAny ? hasShapes(project, selected) : hasFeatures)
  const of = { place: 'export', part: 'Export', icon: Download } as const
  const chosen = { ...of, part: isAny ? 'Export, selected' : 'Export' }
  return [
    { ...of, id: 'export.project', label: 'Project file', run: () => void saveAs(() => saveProject()) },
    { ...of, id: 'export.image', label: 'Map image', run: () => void saveAs(savePicture) },
    { ...of, id: 'export.print', label: 'Print or PDF', icon: Printer, shortcut: 'Ctrl+P', run: () => void printMap() },
    ...(sheets.length ? [{ ...chosen, id: 'export.sheets', label: 'Route sheets', icon: Printer, run: () => void printSheets(sheets) }] : []),
    ...(tableOpen && (hasFeatures || Object.keys(project.layers).length > 0) ? [{ ...of, id: 'export.table', label: 'Table', run: () => void saveAs(saveTable) }] : []),
    ...FORMATS.map(({ format, label, ending }) => ({ ...chosen, id: `export.${format}`, label, disabled: cannotWrite, run: () => void saveAs(() => saveShapes(format, ending)) })),
    ...(routes.length ? [{ ...chosen, id: 'export.gtfs', label: 'GTFS', run: () => exporting.set({ feedOpen: true }) }] : []),
    ...(routes.some((route) => canRun(project, route)) ? [{ ...chosen, id: 'export.costing', label: 'Costing tool', run: () => void attempt(sendToCosting) }] : []),
  ]
}

const DRAW = { place: 'draw', part: 'Draw' } as const
/** Those that come and go while drawing. They would fill the list of what was used. */
const isUncounted = ({ place }: Command) => place === 'draw'

/** Every command that is there now, in the order of the menus. Which files can be written takes the longest to say, so a menu without them leaves them out. */
export function commandsNow(project: Project, withExports = true): Command[] {
  const { baseMap, network } = view.get()
  const isDark = theme.get().theme === 'dark'
  const { id: baseMapNow } = baseMapFor(baseMap, theme.get().theme)
  const all: Command[] = [
    { id: 'project.new', place: 'project', label: 'New', name: 'New project', icon: FilePlus2, run: () => void createProject() },
    { id: 'project.open', place: 'project', label: 'Open', name: 'Open project', icon: FolderOpen, run: () => chooseFiles() },
    ...(linkState(project, costingLink.get()) ? [{ id: 'project.link', place: 'header' as const, label: 'Costing link', icon: Link2, run: () => setLinkOpen(true) }] : []),
    { id: 'add.area', place: 'add', part: 'Add', label: 'Study area', icon: SquareDashed, run: addArea },
    { id: 'add.file', place: 'add', part: 'Add', label: 'Data file', icon: FileUp, run: () => chooseFiles() },
    { id: 'add.gtfs', place: 'add', part: 'Add', label: 'GTFS feed', icon: BusFront, about: 'From transit agencies here', run: () => openPanel('timetables') },
    { id: 'add.places', place: 'add', part: 'Add', label: 'OpenStreetMap data', icon: MapPin, about: 'Places, routes and areas nearby', run: () => openPanel('places') },
    // Its panel opens with this kind alone, so that the area can be seen before anything is added.
    ...PLACES.map(({ id, name }) => ({ id: `add.places.${id}`, place: 'places' as const, part: 'OpenStreetMap', label: name, icon: MapPin, run: () => { choosePlace(id); openPanel('places') } })),
    { ...DRAW, id: 'draw.transit', label: 'Transit route', icon: Route, run: () => drawLine(true) },
    { ...DRAW, id: 'draw.zone', label: 'Microtransit zone', icon: Square, run: () => drawPolygon(true) },
    ...TOOLS.map(({ tool, label, key, icon }) => ({ ...DRAW, id: `draw.${tool}`, label, icon, shortcut: key, // The Line tool keeps what it drew last, and a transit route has its own entry. So do Polygon and a zone.
      run: () => (tool === 'line' ? drawLine(false) : tool === 'polygon' ? drawPolygon(false) : startTool(tool)) })),
    ...(withExports ? exportsNow(project) : []),
    { id: 'present', place: 'header', label: 'Present', icon: Presentation, run: startPresenting },
    { id: 'settings', place: 'header', label: 'Settings', icon: Settings, run: () => toggleSettings(true) },
    { id: 'theme', place: 'header', label: isDark ? 'Light theme' : 'Dark theme', icon: isDark ? Sun : Moon, run: () => setTheme(isDark ? 'light' : 'dark') },
    ...(hasRoutes(project) ? NETWORK_VIEWS.map(({ value, label }) => ({ id: `network.${value}`, place: 'network' as const, part: 'Network on the map', label, icon: Route, checked: network === value, run: () => view.set({ network: value, handle: null }) })) : []),
    ...baseMaps().map(({ id, name }) => ({ id: `baseMap.${id}`, place: 'baseMap' as const, part: 'Base map', label: name, icon: Layers, checked: id === baseMapNow, run: () => view.set({ baseMap: id }) })),
  ]
  return all.map((command) => (isUncounted(command) ? command : { ...command, run: () => { noteUse(command.id); command.run() } }))
}
export const commandsIn = (project: Project, place: Place): Command[] => commandsNow(project, place === 'export').filter((command) => command.place === place)
/** Does nothing when it is not there now. */
export const runCommand = (id: string): void => commandsNow(store.get(), id.startsWith('export.')).find((command) => command.id === id)?.run()

/** As entries of a menu. In some menus only what is chosen has a mark. */
export const asMenu = (commands: readonly Command[], { hasIcons = false } = {}): MenuItem[] =>
  commands.map(({ label, icon, shortcut, about, checked, disabled, run }) => ({
    label, onSelect: run, ...(hasIcons && { icon }), ...(shortcut && { shortcut }), ...(about && { about }), ...(checked !== undefined && { checked }), ...(disabled !== undefined && { disabled }),
  }))
