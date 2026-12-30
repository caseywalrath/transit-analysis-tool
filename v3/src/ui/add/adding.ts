// Bringing files in: what was read, and the choices made before it is added.
import type { FeedFile, Found, GivenFile, ShapeSet, Unread } from '../../data/openFile.ts'
import type { CountReview } from '../../engines/riderCounts.ts'
import type { Places } from '../../engines/files/csv.ts'
import { columnsOf as columnsIn, nameField } from '../../engines/files/fields.ts'
import type { FileShape } from '../../engines/files/shapes.ts'
import { readFeed, type OpenedFeed } from '../../feeds.ts'
import { addDrawings, addFeed, addLayer, forecastOf, layerFile, nameIn, setFeedFile } from '../../project/addShapes.ts'
import { newId } from '../../project/create.ts'
import type { FeedSource, FileRef, Id } from '../../project/types.ts'
import { library, store } from '../../session.ts'
import { createStore, mapCommands, select, view } from '../../view.ts'
import { isCanceled } from '../../worker/client.ts'
import { run } from '../../worker/run.ts'
import { leaveDrawing } from '../actions.ts'
import { openFromFile } from '../projects.ts'
import { applyCounts, loadCountFeeds, reviewFile } from './counts.ts'

/** More than this start out as a layer. */
const FEW = 100
/** More than this can only be a layer. */
export const MOST_FEATURES = 1000

export interface Adding {
  /** `places` and `timetables` are choosing among those around. */
  step: 'closed' | 'places' | 'timetables' | 'downloading' | 'reading' | 'ready' | 'adding'
  /** How much of a feed was read, from 0 to 1. */
  share: number | null
  files: readonly GivenFile[]
  sets: readonly ShapeSet[]
  /** Count-only files wait together so Cancel leaves all the previous counts in place. */
  pending: readonly ShapeSet[]
  reviews: Readonly<Record<string, CountReview>>
  unread: readonly Unread[]
  /** Place columns chosen by hand, by the key of the set. */
  places: Readonly<Record<string, Partial<Record<'lat' | 'lng', string>>>>
  as: 'features' | 'layer' | 'riders'
  /** The column that names the shapes, by the key of the set. An empty one is none. */
  names: Readonly<Record<string, string>>
  /** Those that are not added, by the key of the set. */
  left: Readonly<Record<string, true>>
  /** The browser would not store a file. */
  noRoom: boolean
  /** A timetable could not be downloaded. */
  failed: boolean
  /** What a file of boardings calls transit routes and stops that are not here. */
  missed: readonly string[]
}
const hasCounts = ({ counts, countSource }: ShapeSet) => !!counts || !!countSource
const CLOSED: Adding = { step: 'closed', share: null, files: [], sets: [], pending: [], reviews: {}, unread: [], places: {}, as: 'features', names: {}, left: {}, noRoom: false, failed: false, missed: [] }
export const adding = createStore<Adding>(CLOSED)

export const columnsOf = (shapes: readonly FileShape[]): string[] => columnsIn(shapes.map(({ fields }) => fields))
export const chosenOf = ({ sets, left }: Pick<Adding, 'sets' | 'left'>): ShapeSet[] => sets.filter(({ key }) => !left[key])
export const countOf = (sets: readonly ShapeSet[]): number => sets.reduce((sum, { shapes }) => sum + shapes.length, 0)
/** The column in use for a set's names. */
export const nameColumnOf = ({ key, shapes }: ShapeSet, names: Adding['names']): string | undefined => (key in names ? names[key] || undefined : nameField(columnsOf(shapes)))

/** Opens a panel to choose from what others publish. */
export function openPanel(step: 'places' | 'timetables'): void {
  leaveDrawing()
  adding.set({ ...CLOSED, step })
  view.set({ preview: null, settingsOpen: false, linkOpen: false, menu: null })
  select([])
  const stop = view.subscribe(() => {
    const isOpen = adding.get().step === step
    // Whatever is selected has details of its own.
    if (isOpen && !view.get().selected.length) return
    stop()
    if (isOpen) stopAdding()
  })
}

/** Opens the browser's own file chooser. */
export function chooseFiles(onChoose: (files: readonly File[]) => void = receiveFiles): void {
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true })
  input.onchange = () => onChoose([...input.files ?? []])
  input.click()
}
/** Gives a feed whose file is gone another one. */
export function replaceFeed(id: Id): void {
  chooseFiles((chosen) => void (async () => {
    const files: GivenFile[] = chosen.map((file) => ({ name: file.name, data: file }))
    if (!files.length) return
    adding.set({ ...CLOSED, step: 'reading', files })
    const found = await run('openFiles', { files }, { slot: 'openFiles' }).catch(() => null)
    const read = found?.feeds.length ? await readFeeds(found.feeds.slice(0, 1), files) : { added: [], unread: files.map(({ name }): Unread => ({ name, problem: 'unreadable' })), noRoom: false }
    if (!read || adding.get().files !== files) return
    const [one] = read.added
    if (!one) return adding.set({ step: 'ready', unread: read.unread, noRoom: read.noRoom })
    store.edit('Replace feed', (draft) => setFeedFile(draft, id, one.file, one.feed.busiest))
    stopAdding()
  })())
}

/** Reads files, however they came. A project opens at once; shapes wait to be added. */
export function receiveFiles(files: readonly File[]): void {
  if (!files.length) return
  leaveDrawing()
  adding.set({ ...CLOSED, step: 'reading', files: files.map((file) => ({ name: file.name, data: file })) })
  view.set({ preview: null, settingsOpen: false, linkOpen: false, menu: null })
  void read()
}

/** Adds a feed from the public catalog. */
export async function addDownload(agency: string, from: FeedSource['from'], download: () => Promise<Blob | null>): Promise<void> {
  const files: GivenFile[] = []
  adding.set({ ...CLOSED, step: 'downloading', files })
  const isWanted = () => adding.get().files === files
  const data = await download().catch(() => null)
  if (!isWanted()) return
  if (!data) {
    openPanel('timetables')
    return adding.set({ failed: true })
  }
  adding.set({ step: 'reading' })
  const added = await bringFeeds([{ name: `${agency}.zip`, data }], files, from)
  if (!added) return
  if (added.unread.length || added.noRoom) adding.set({ step: 'ready', ...added })
  else stopAdding()
}

async function read(): Promise<void> {
  const { files } = adding.get()
  const projectId = store.get().id
  let found: Found
  try {
    found = await run('openFiles', { files: [...files] }, { slot: 'openFiles' })
  } catch (error) {
    if (isCanceled(error)) return
    found = { sets: [], feeds: [], unread: files.map(({ name }) => ({ name, problem: 'unreadable' })) }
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
  const { feeds } = found
  const unread = [...found.unread]
  if (feeds.length) {
    const added = await bringFeeds(feeds, files)
    if (!added) return
    unread.push(...added.unread)
    adding.set({ noRoom: added.noRoom })
  }
  // After the feeds, which may be what they are of.
  const missed: string[] = []
  const sets: ShapeSet[] = []
  const reviews: Record<string, CountReview> = {}
  const pending: ShapeSet[] = []
  if (found.sets.some(hasCounts)) await loadCountFeeds()
  if (adding.get().files !== files || adding.get().step !== 'reading') return
  if (store.get().id !== projectId) return stopAdding()
  for (const set of found.sets) {
    if (set.countProblem) unread.push({ name: set.name, ...set.countProblem })
    if (hasCounts(set)) {
      const review = reviewFile(set.countSource ?? { rows: set.counts!, fields: [] })
      reviews[set.key] = review
      if (!set.table?.places) {
        if (review.problem) unread.push({ name: set.name, ...review.problem })
        else pending.push(set)
        continue
      }
    }
    sets.push(set)
  }
  if (pending.length && !pending.some(({ key }) => reviews[key]!.questions.length)) {
    const left = applyCounts(pending.map(({ key }) => reviews[key]!))
    if (Array.isArray(left)) missed.push(...left)
    else if (left) unread.push({ name: pending.map(({ name }) => name).join(', '), ...left })
    else {
      // These may still have place columns that the planner can identify.
      for (const set of pending) unread.push({ name: set.name, problem: 'noMatch' })
      sets.push(...pending)
    }
    pending.length = 0
  }
  if (!sets.length && !pending.length && !unread.length && !missed.length && !adding.get().noRoom) return stopAdding()
  adding.set({ step: 'ready', sets, pending, reviews, unread, missed, as: countOf(sets) > FEW || sets.some(({ shapes }) => shapes.some(({ geometry }) => geometry.type === 'polygon') && forecastOf(shapes)) ? 'layer' : 'features' })
  view.set({ preview: sets.flatMap(({ shapes }) => shapes) })
}

/** Stores feeds and reads them. Null when the panel was closed meanwhile. */
async function readFeeds(given: readonly FeedFile[], files: Adding['files']): Promise<{ added: { file: FileRef; feed: OpenedFeed; name: string }[]; unread: Unread[]; noRoom: boolean } | null> {
  const unread: Unread[] = []
  const added: { file: FileRef; feed: OpenedFeed; name: string }[] = []
  const reader = new AbortController()
  const isWanted = () => adding.get().files === files && adding.get().step === 'reading'
  const stop = adding.subscribe(() => { if (!isWanted()) reader.abort() })
  let noRoom = false
  for (const [i, { name, data }] of given.entries()) {
    const file: FileRef = { id: newId(), name, kind: 'gtfs', bytes: data.size }
    try { await library.addFile(file.id, data) } catch { noRoom = true; break }
    const feed = await readFeed(file.id, { signal: reader.signal, onProgress: (share) => { if (isWanted()) adding.set({ share: (i + share) / given.length }) } }).catch(() => null)
    if (!isWanted()) break
    if (feed) added.push({ file, feed, name: feed.agency?.name || name.replace(/\.zip$/i, '') })
    else unread.push({ name, problem: 'unreadable' })
  }
  stop()
  if (!isWanted()) return null
  adding.set({ share: null })
  return { added, unread, noRoom }
}
/** They need no choices, so they are added as soon as they are read. */
async function bringFeeds(given: readonly FeedFile[], files: Adding['files'], from?: FeedSource['from']): Promise<{ unread: Unread[]; noRoom: boolean } | null> {
  const read = await readFeeds(given, files)
  if (!read) return null
  const { added, unread, noRoom } = read
  if (added.length) {
    const made: Id[] = []
    store.edit('Add feed', (draft) => { for (const { file, feed, name } of added.toReversed()) made.unshift(addFeed(draft, file, name, feed.busiest, from)) })
    select(made)
    mapCommands.send({ do: 'fit', ids: made })
  }
  return { unread, noRoom }
}

export function chooseCount(set: ShapeSet, label: string, value: string): void {
  const { reviews } = adding.get()
  const answers = new Map<string, string>()
  for (const question of reviews[set.key]!.questions) {
    if (question.value !== undefined) answers.set(question.label, question.value)
  }
  answers.set(label, value)
  adding.set({ reviews: { ...reviews, [set.key]: reviewFile(set.countSource!, answers) } })
}

/** Takes a set out of what is added, or puts it back. */
export function chooseSet(key: string, isChosen: boolean): void {
  const { sets, left: { [key]: _, ...others } } = adding.get()
  const left: Adding['left'] = isChosen ? others : { ...others, [key]: true }
  adding.set({ left, ...(countOf(chosenOf({ sets, left })) > MOST_FEATURES && { as: 'layer' as const }) })
  view.set({ preview: chosenOf({ sets, left }).flatMap(({ shapes }) => shapes) })
}

/** Reads a CSV again with a place column chosen by hand. */
export function choosePlace(key: string, axis: 'lat' | 'lng', column: string): void {
  const { places } = adding.get()
  adding.set({ places: { ...places, [key]: { ...places[key], [axis]: column } } })
  const { lat, lng } = adding.get().places[key]!
  if (lat && lng) void placeAgain(key, { lat, lng })
}
/** Only that one: what came with it may be added already. */
async function placeAgain(key: string, places: Places): Promise<void> {
  const { files } = adding.get()
  try {
    const found = await run('openFiles', { files: [...files], places: { [key]: places } }, { slot: 'openFiles' })
    const again = found.sets.find((set) => set.key === key)
    if (!again || adding.get().files !== files || adding.get().step !== 'ready') return
    const sets = adding.get().sets.map((set) => (set.key === key ? again : set))
    adding.set({ sets, as: countOf(sets) > FEW ? 'layer' : 'features' })
    view.set({ preview: sets.flatMap(({ shapes }) => shapes) })
  } catch (error) {
    if (isCanceled(error)) return
    console.error(error)
    const { sets, unread } = adding.get()
    adding.set({ unread: [...unread, ...sets.filter((set) => set.key === key).map(({ name }) => ({ name, problem: 'unreadable' as const }))] })
  }
}

export function stopAdding(): void {
  adding.set(CLOSED)
  view.set({ preview: null })
}

export async function finishAdding(): Promise<void> {
  const { as, names, pending, reviews, unread, sets: all } = adding.get()
  const sets = chosenOf(adding.get())
  if (pending.length || as === 'riders') {
    const files = pending.length ? pending : sets
    const selected = files.map(({ key }) => reviews[key]!)
    if (selected.some((review) => !review?.rows.length)) return
    const result = applyCounts(selected)
    const rest = pending.length ? all : []
    const errors = [...unread]
    const missed = Array.isArray(result) ? result : []
    if (!result) for (const { name } of files) errors.push({ name, problem: 'noMatch' })
    else if (!Array.isArray(result)) errors.push({ name: files.map((set) => set.name).join(', '), ...result })
    if (!rest.length && !missed.length && !errors.length) return stopAdding()
    view.set({ preview: rest.flatMap(({ shapes }) => shapes) })
    return adding.set({ sets: rest, pending: [], missed, unread: errors })
  }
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
