// What this tab is looking at: selection, open panels, the active tool. Not saved in the project and not undone.
// The map and the interface never import each other; they meet here and in the project store.
import type { Id, LngLat } from './project/types.ts'

export type Tool = 'select' | 'point' | 'line' | 'route' | 'polygon' | 'text' | 'measure'
export interface View {
  /** In the order chosen. Ids of features, transit routes, layers and results, never groups. */
  selected: readonly Id[]
  /** Under the pointer, on the map or in a list. */
  hover: Id | null
  tool: Tool
  /** The project itself in the details panel, shown while nothing is selected. */
  projectOpen: boolean
  listOpen: boolean
  tableOpen: boolean
  /** A right-click menu for the selection, in window coordinates. */
  menu: { x: number; y: number } | null
  /** Being renamed in the list. */
  renaming: Id | null
  baseMap: string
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
  selected: [], hover: null, tool: 'select', projectOpen: false, listOpen: true, tableOpen: false, menu: null, renaming: null, baseMap: '',
})

/** Replaces the selection. Closes the project panel, which would be hidden behind the details anyway. */
export function select(ids: readonly Id[]): void {
  const same = ids.length === view.get().selected.length && ids.every((id, i) => id === view.get().selected[i])
  view.set({ selected: same ? view.get().selected : ids, projectOpen: false, menu: null })
}
/** Adds what is not selected; if all of it already is, takes it out. */
export function toggleSelected(ids: readonly Id[]): void {
  const { selected } = view.get()
  select(ids.every((id) => selected.includes(id)) ? selected.filter((id) => !ids.includes(id)) : [...selected, ...ids.filter((id) => !selected.includes(id))])
}

export type MapCommand =
  | { do: 'zoomIn' } | { do: 'zoomOut' }
  /** Brings these into view. */
  | { do: 'fit'; ids: readonly Id[] }
  | { do: 'goTo'; at: LngLat; zoom?: number; bounds?: [LngLat, LngLat] }
const receivers = new Set<(command: MapCommand) => void>()
export const mapCommands = {
  send(command: MapCommand): void { for (const receive of [...receivers]) receive(command) },
  receive(receiver: (command: MapCommand) => void): () => void {
    receivers.add(receiver)
    return () => { receivers.delete(receiver) }
  },
}
