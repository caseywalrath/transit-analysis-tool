// What this tab is looking at: selection, open panels, the active tool. Not saved in the project and not undone.
// The map and the interface never import each other; they meet here and in the project store.
import type { MapHit, NetworkView } from './project/mapInteraction.ts'
import type { Handle } from './project/shape.ts'
import type { SettingsId } from './project/settings.ts'
import { WHOLE, type Scope } from './project/transit.ts'
import type { FileShape } from './engines/files/shapes.ts'
import type { Box } from './engines/prefetchGrid.ts'
import type { DayType, Id, LngLat } from './project/types.ts'

export type Tool = 'select' | 'point' | 'line' | 'polygon' | 'text' | 'measure'
export interface View {
  /** Network shown on the map, independent of analysis inputs. */
  network: NetworkView
  /** Choices under the pointer and the one currently previewed. */
  under: readonly MapHit[]
  hoverHit: MapHit | null
  /** The arrow or the place of a result that the pointer is on, on the map or in a list. The others step back. */
  pointed: MapHit | null
  /** In the order chosen. Ids of features, transit routes, layers and results, never groups. */
  selected: readonly Id[]
  /** Under the pointer, on the map or in a list. */
  hover: Id | null
  /** Chosen shapes of the selected layer, by their place in its file. */
  shapes: readonly number[]
  /** Whether dragging with Select draws a box without Shift. */
  boxing: boolean
  /** The choice between them, right after a click on Select. */
  picking: boolean
  /** The results or layers whose legends show because they were selected last. Null before there are any, empty once they were closed. */
  legendOf: readonly Id[] | null
  /** The one class of a result that shows on the map, chosen in the legend. */
  band: { id: Id; at: number } | null
  /** What the timeline of an ADA service area is at, in minutes after midnight. */
  moment: { day: DayType; at: number }
  /** Read from a file and not added yet. */
  preview: readonly FileShape[] | null
  tool: Tool
  /** Only the map, its title and its legend show, and nothing can be selected. */
  presenting: boolean
  /** The project's settings, in the details panel over whatever is selected. */
  settingsOpen: boolean
  /** The link with the costing tool, in the same place. */
  linkOpen: boolean
  /** The sections of Settings that are unfolded. */
  settings: readonly SettingsId[]
  /** The one that a link leads to, until it is shown. */
  settingsAt: SettingsId | null
  /** The field there that a link leads to, when it is about one: its label, or the id of a class of transit routes. */
  settingsField: string | null
  /** Where the figures of the selected points come from, in a dialog. */
  sourcesOpen: boolean
  listOpen: boolean
  tableOpen: boolean
  /** Which table of a feed is open. Drawn transit routes have the first two. */
  feedPart: 'routes' | 'timetable' | 'hours' | 'stops'
  /** The column to show in the table, until it is. */
  tableColumn: string | null
  /** Which table of a result with several is open, by its place. */
  resultPart: number
  /** A right-click menu for the selection, in window coordinates. */
  menu: { x: number; y: number } | null
  /** Being renamed in the list. */
  renaming: Id | null
  baseMap: string
  /** Pixels of the map that the details and the table lie over. */
  covered: { right: number; bottom: number }
  /** The middle of the map. */
  center: LngLat
  /** What the map shows, apart from what is covered. */
  box: Box
  /** Degrees per screen pixel at the middle of the map. */
  pixel: LngLat
  /** How far the map is turned from north, and tilted, in degrees. */
  bearing: number
  pitch: number
  /** Where the right-click menu was opened on the map. */
  spot: LngLat | null
  /** The street the right-click menu is about instead, one of those around the selected points. */
  street: Street | null
  /** A drawing in progress, for the bar above the map. */
  drawing: Drawing | null
  /** The point of the selected drawing that Delete removes. */
  handle: Handle | null
  /** Which direction and pattern of the selected transit route its details are about. */
  scope: Scope
  /** The drawing of the selected transit route that was clicked, when it has several. */
  drawingId: Id | null
  /** Legs waiting for a street answer, or left straight because there was none. */
  streets: 'waiting' | 'failed' | null
}
export interface Street { id: number; name?: string; closed: boolean }
export interface Drawing {
  tool: Exclude<Tool, 'select' | 'point' | 'text'>
  miles: number
  /** Once closed, for Polygon and Measure. */
  squareMiles: number | null
  /** Of a circle being pulled. */
  radius: number | null
  /** A shape that a second click completes. */
  isPulled: boolean
  canFinish: boolean
}

export interface Store<T> {
  get: () => T
  set: (change: Partial<T>) => void
  subscribe: (listener: () => void) => () => void
}
export function createStore<T extends object>(initial: T): Store<T> {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set(change) {
      if ((Object.keys(change) as (keyof T)[]).every((key) => Object.is(change[key], current[key]))) return
      current = { ...current, ...change }
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

export const view = createStore<View>({
  network: 'all', under: [], hoverHit: null, pointed: null,
  selected: [], hover: null, shapes: [], boxing: false, picking: false, legendOf: null, band: null, moment: { day: 'weekday', at: 450 }, preview: null, tool: 'select', presenting: false, settingsOpen: false, linkOpen: false, settings: [], settingsAt: null, settingsField: null, sourcesOpen: false, listOpen: true, tableOpen: false, feedPart: 'routes', tableColumn: null, resultPart: 0, menu: null, renaming: null, baseMap: '',
  covered: { right: 0, bottom: 0 }, center: [-104.9903, 39.7392], box: [-105.24, 39.6, -104.74, 39.88], pixel: [0.0005, 0.0004], bearing: 0, pitch: 0,
  spot: null, street: null, drawing: null, handle: null, scope: WHOLE, drawingId: null, streets: null,
})

const NONE: readonly number[] = []
/** Replaces the selection and shows its details. `shapes` are for one layer. */
export function select(ids: readonly Id[], shapes = NONE): void {
  const same = ids.length === view.get().selected.length && ids.every((id, i) => id === view.get().selected[i])
  view.set({ selected: same ? view.get().selected : ids, settingsOpen: false, linkOpen: false, menu: null, street: null, handle: null, shapes, ...(!same && { scope: WHOLE, drawingId: null }) })
}
/** Opens Settings at one of its sections, or at a field there. */
export const openSettings = (section: SettingsId, field: string | null = null): void => view.set({ settingsField: field, sourcesOpen: false, settingsOpen: true, linkOpen: false, settings: [section], settingsAt: section, menu: null })
/** Adds what is not selected; if all of it already is, takes it out. */
export const toggleSelected = (ids: readonly Id[]): void => select(toggled(ids))
export function toggled(ids: readonly Id[]): Id[] {
  const { selected } = view.get()
  return ids.every((id) => selected.includes(id)) ? selected.filter((id) => !ids.includes(id)) : [...selected, ...ids.filter((id) => !selected.includes(id))]
}

/** A transit route as its own map shows it. */
export interface RouteAlone { color: string; paths: readonly (readonly LngLat[])[]; stops: readonly { name: string; at: LngLat }[] }
export type MapCommand =
  | { do: 'zoomIn' } | { do: 'zoomOut' } | { do: 'north' }
  /** Brings these into view. */
  | { do: 'fit'; ids: readonly Id[] }
  | { do: 'goTo'; at: LngLat; zoom?: number; bounds?: [LngLat, LngLat] }
  /** A picture of the map as it looks, without what is selected. */
  | { do: 'picture'; /** For paper, where it is this large and its legend beside it. */ place?: { width: number; height: number }; give: (picture: Blob | null) => void }
  /** A picture of each of these alone, one after the other. */
  | { do: 'routeMaps'; routes: readonly RouteAlone[]; signal: AbortSignal; give: (at: number, picture: Blob | null) => void }
  /** A drawing was finished, and glows for a moment. */
  | { do: 'drawn'; id: Id }
  /** For the drawing in progress. */
  | { do: 'finish' } | { do: 'undoPoint' } | { do: 'cancel' }
const receivers = new Set<(command: MapCommand) => void>()
export const mapCommands = {
  send(command: MapCommand): void { for (const receive of [...receivers]) receive(command) },
  receive(receiver: (command: MapCommand) => void): () => void {
    receivers.add(receiver)
    return () => { receivers.delete(receiver) }
  },
}
