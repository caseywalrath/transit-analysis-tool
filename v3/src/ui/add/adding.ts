// Bringing files in: what was read, and the choices made before it is added.
import { type Found, type GivenFile, type ShapeSet, type Unread } from '../../data/openFile.ts'
import type { Places } from '../../engines/files/csv.ts'
import { nameField } from '../../engines/files/fields.ts'
import type { FileShape } from '../../engines/files/shapes.ts'
import { addDrawings, addLayer, layerFile, nameIn } from '../../project/addShapes.ts'
import { newId } from '../../project/create.ts'
import type { FileRef, Id } from '../../project/types.ts'
import { library, store } from '../../session.ts'
import { createStore, mapCommands, select, view } from '../../view.ts'
import { isCanceled } from '../../worker/client.ts'
import { run } from '../../worker/run.ts'
import { leaveDrawing } from '../actions.ts'
import { openFromFile } from '../projects.ts'

/** More than this start out as a layer. */
const FEW = 100
/** More than this can only be a layer. */
export const MOST_FEATURES = 1000

export interface Adding {
  step: 'closed' | 'reading' | 'ready' | 'adding'
  files: readonly GivenFile[]
  sets: readonly ShapeSet[]
  unread: readonly Unread[]
  /** Place columns chosen by hand, by the key of the set. */
  places: Readonly<Record<string, Partial<Record<'lat' | 'lng', string>>>>
  as: 'features' | 'layer'
  /** The column that names the shapes, by the key of the set. An empty one is none. */
  names: Readonly<Record<string, string>>
  /** The browser would not store a file. */
  noRoom: boolean
}
const CLOSED: Adding = { step: 'closed', files: [], sets: [], unread: [], places: {}, as: 'features', names: {}, noRoom: false }
export const adding = createStore<Adding>(CLOSED)

export const columnsOf = (shapes: readonly FileShape[]): string[] => [...new Set(shapes.flatMap(({ fields }) => Object.keys(fields)))]
export const countOf = (sets: readonly ShapeSet[]): number => sets.reduce((sum, { shapes }) => sum + shapes.length, 0)
/** The column in use for a set's names. */
export const nameColumnOf = ({ key, shapes }: ShapeSet, names: Adding['names']): string | undefined => (key in names ? names[key] || undefined : nameField(columnsOf(shapes)))

/** Opens the browser's own file chooser. */
export function chooseFiles(): void {
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true })
  input.onchange = () => receiveFiles([...input.files ?? []])
  input.click()
}

/** Reads files, however they came. A project opens at once; shapes wait to be added. */
export function receiveFiles(files: readonly File[]): void {
  if (!files.length) return
  leaveDrawing()
  adding.set({ ...CLOSED, step: 'reading', files: files.map((file) => ({ name: file.name, data: file })) })
  view.set({ preview: null, projectOpen: false, menu: null })
  void read()
}

async function read(): Promise<void> {
  const { files, places } = adding.get()
  const whole = Object.fromEntries(Object.entries(places).filter((entry): entry is [string, { lat: string; lng: string }] => !!entry[1].lat && !!entry[1].lng))
  let found: Found
  try {
    found = await run('openFiles', { files: [...files], places: whole satisfies Record<string, Places> }, { slot: 'openFiles' })
  } catch (error) {
    if (isCanceled(error)) return
    found = { sets: [], unread: files.map(({ name }) => ({ name, problem: 'unreadable' })) }
  }
  // Closed meanwhile, or given other files.
  if (adding.get().files !== files || adding.get().step === 'closed') return
  if (found.project) {
    try {
      await openFromFile(found.project.project, found.project.files)
      return stopAdding()
    } catch {
      return adding.set({ step: 'ready', noRoom: true })
    }
  }
  const { sets, unread } = found
  adding.set({ step: 'ready', sets, unread, as: countOf(sets) > FEW ? 'layer' : 'features' })
  view.set({ preview: sets.flatMap(({ shapes }) => shapes) })
}

/** Reads a CSV again with a place column chosen by hand. */
export function choosePlace(key: string, axis: 'lat' | 'lng', column: string): void {
  const { places } = adding.get()
  adding.set({ places: { ...places, [key]: { ...places[key], [axis]: column } } })
  if (adding.get().places[key]!.lat && adding.get().places[key]!.lng) void read()
}

export function stopAdding(): void {
  adding.set(CLOSED)
  view.set({ preview: null })
}

export async function finishAdding(): Promise<void> {
  const { sets, as, names } = adding.get()
  const chosen = sets.filter(({ shapes }) => shapes.length).map((set) => {
    const column = nameColumnOf(set, names)
    const shapes = set.key in names ? set.shapes.map(({ name: _, ...shape }) => ({ ...shape, name: nameIn(shape, column) })) : set.shapes
    return { ...set, shapes, column }
  })
  if (!chosen.length) return
  const made: Id[] = []
  if (as === 'features') store.edit('Add file', (draft) => { for (const { name, shapes } of chosen.toReversed()) made.unshift(...addDrawings(draft, shapes, name)) })
  else {
    adding.set({ step: 'adding', noRoom: false })
    const files: FileRef[] = []
    try {
      for (const { name, shapes } of chosen) {
        const data = layerFile(shapes)
        files.push({ id: newId(), name, kind: 'data', bytes: data.size })
        await library.addFile(files.at(-1)!.id, data)
      }
    } catch {
      return adding.set({ step: 'ready', noRoom: true })
    }
    // Closed while the files were being stored.
    if (adding.get().step !== 'adding') return
    store.edit('Add file', (draft) => { for (const [i, { shapes, column }] of [...chosen.entries()].reverse()) made.unshift(addLayer(draft, shapes, files[i]!, column)) })
  }
  stopAdding()
  select(made)
  mapCommands.send({ do: 'fit', ids: made })
}
