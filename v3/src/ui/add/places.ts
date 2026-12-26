// Bringing in places from OpenStreetMap, and bringing them up to date.
import type { PlacesFound } from '../../data/places.ts'
import type { FileShape } from '../../engines/files/shapes.ts'
import type { Box } from '../../engines/prefetchGrid.ts'
import { addLayer, layerFile, kindsIn } from '../../project/addShapes.ts'
import { newId } from '../../project/create.ts'
import { PLACES, placeKind, type PlaceKind } from '../../project/places.ts'
import { isShapes } from '../../project/routes.ts'
import type { FileRef, Id } from '../../project/types.ts'
import { library, store } from '../../session.ts'
import { createStore, select, view } from '../../view.ts'
import { isCanceled } from '../../worker/client.ts'
import { run } from '../../worker/run.ts'
import { adding, stopAdding } from './adding.ts'

/** The servers give up on more, about a region of a hundred miles by seventy. */
const MOST_DEGREES = 2
export const isTooLarge = ([west, south, east, north]: Box): boolean => (east - west) * (north - south) > MOST_DEGREES

interface Places {
  /** Stays from one time to the next. */
  chosen: readonly PlaceKind[]
  state: 'idle' | 'finding' | 'failed'
  /** The names of those that are not here. */
  missed: readonly string[]
}
export const places = createStore<Places>({ chosen: [], state: 'idle', missed: [] })
export function togglePlace(id: PlaceKind): void {
  const { chosen } = places.get()
  places.set({ chosen: PLACES.map((one) => one.id).filter((one) => chosen.includes(one) !== (one === id)), missed: [] })
}

let turn = 0
/** Leaves this kind alone chosen, and gives up what was asked for before. */
export function choosePlace(id: PlaceKind): void {
  turn++
  places.set({ chosen: [id], state: 'idle', missed: [] })
}

async function stored(name: string, shapes: readonly FileShape[]): Promise<FileRef> {
  const data = layerFile(shapes)
  const file: FileRef = { id: newId(), name, kind: 'data', bytes: data.size }
  await library.addFile(file.id, data)
  return file
}

/** Every chosen kind for what the map shows, each as a layer. */
export async function addPlaces(): Promise<void> {
  const { chosen: kinds } = places.get()
  const { box } = view.get()
  const { id: projectId } = store.get()
  const own = ++turn
  places.set({ state: 'finding', missed: [] })
  let found: PlacesFound = null
  try {
    found = await run('findPlaces', { kinds: [...kinds], box }, { slot: 'findPlaces' })
  } catch (error) {
    if (isCanceled(error)) return
    console.error(error)
  }
  if (own !== turn) return
  // Closed, or another project opened, meanwhile.
  if (adding.get().step !== 'places' || store.get().id !== projectId) return places.set({ state: 'idle' })
  if (!found) return places.set({ state: 'failed' })
  // Lines last, so that they are drawn under the points.
  const some = found.filter(({ shapes }) => shapes.length).sort((a, b) => Number(!!placeKind(a.kind).lines) - Number(!!placeKind(b.kind).lines))
  const missed = found.filter(({ shapes }) => !shapes.length).map(({ kind }) => placeKind(kind).name)
  let files: FileRef[]
  try {
    files = await Promise.all(some.map(({ kind, shapes }) => stored(placeKind(kind).name, shapes)))
  } catch {
    if (own !== turn) return
    places.set({ state: 'idle' })
    return adding.set({ step: 'ready', noRoom: true })
  }
  if (own !== turn) return
  places.set({ state: 'idle', missed })
  if (!some.length) return
  const made: Id[] = []
  store.edit('Add places', (draft) => {
    for (const [i, { kind, shapes }] of [...some.entries()].reverse()) {
      const id = addLayer(draft, shapes, files[i]!, 'name')
      const layer = draft.layers[id]!
      if (isShapes(layer)) layer.source.from = { places: kind, box }
      layer.look = { color: placeKind(kind).color }
      made.unshift(id)
    }
  })
  // What was not found stays to be seen.
  if (missed.length) return view.set({ legendOf: made })
  stopAdding()
  select(made)
}

/** The layer that is being brought up to date, or could not be. */
export const refreshing = createStore<{ id: Id | null; failed: boolean }>({ id: null, failed: false })
export async function refreshPlaces(id: Id): Promise<void> {
  const layer = store.get().layers[id]
  const from = isShapes(layer) && layer.source.from
  if (!from) return
  refreshing.set({ id, failed: false })
  try {
    const found = await run('findPlaces', { kinds: [from.places], box: from.box }, { slot: 'refreshPlaces' })
    const shapes = found?.[0]?.shapes
    if (!shapes?.length) return refreshing.set({ id, failed: true })
    const file = await stored(layer.name, shapes)
    store.edit('Refresh', (draft) => {
      const { source } = draft.layers[id] ?? {}
      if (source?.kind !== 'shapes') return
      draft.files[file.id] = file
      source.fileId = file.id
      source.has = kindsIn(shapes)
    })
    if (refreshing.get().id === id) refreshing.set({ id: null })
  } catch (error) {
    if (isCanceled(error)) return
    console.error(error)
    refreshing.set({ id, failed: true })
  }
}
