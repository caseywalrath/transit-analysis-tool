// The open project, where it is saved, and which project a tab starts with.
import { createAutosave } from './project/autosave.ts'
import { newId, newProject } from './project/create.ts'
import { openLibrary, SavedElsewhere } from './project/library.ts'
import { deleteLink, findLink } from './project/linkStore.ts'
import { isOlder, OpenError, readProject, type OpenProblem } from './project/open.ts'
import type { PackedFile } from './project/projectFile.ts'
import { createProjectStore } from './project/store.ts'
import type { Id, Project } from './project/types.ts'
import { createStore } from './view.ts'
import { claim, readTabValue, readValue, removeValue, valueNames, writeTabValue, writeValue } from './storage.ts'

export const library = openLibrary()
export const store = createProjectStore(newProject())
/** This page, as the one that saved something. */
const WRITER = newId()
export const autosave = createAutosave(store, library, 0, undefined, WRITER)

const claimName = (id: Id) => `project:${id}`
/** Gives the open project back for other tabs to use. */
let release = () => {}
let claimed: Id | null = null

/** The open project as it was saved in an older format, until someone keeps a copy of that or does not want one. */
export const converted = createStore<{ older: Project | null }>({ older: null })
/** Those that were brought up to date before they opened, since what a closed page left had to be saved. */
const broughtUp = new Map<Id, Project>()

function show(project: Project, revision: number, giveBack: () => void, older: Project | null = null): void {
  converted.set({ older })
  release()
  release = giveBack
  claimed = project.id
  store.open(project)
  autosave.opened(revision)
  writeTabValue('project', project.id)
}

/** `elsewhere`: open in another tab. `notSaved`: the project open now would lose changes, so it stays. */
export type Opened = 'opened' | 'elsewhere' | 'gone' | 'notSaved' | OpenProblem

/** Opens a saved project. `discard` gives up changes to the open one that cannot be saved. */
export async function openSaved(id: Id, { waitMs = 0, discard = false } = {}): Promise<Opened> {
  if (id === claimed) return 'opened'
  const giveBack = await claim(claimName(id), waitMs)
  if (!giveBack) return 'elsewhere'
  let opened: Opened = 'gone'
  try {
    await recover(LEFT + id)
    const saved = await library.load(id)
    if (saved) opened = (await autosave.flush()) || discard ? 'opened' : 'notSaved'
    if (saved && opened === 'opened') {
      show(saved.project, saved.revision, giveBack, saved.older ?? broughtUp.get(id) ?? null)
      broughtUp.delete(id)
      return opened
    }
  } catch (error) {
    giveBack()
    if (error instanceof OpenError) return error.problem
    throw error
  }
  giveBack()
  return opened
}

/** Opens a project that is not saved yet: a new one, or one read from a file. An empty one is saved once something is in it. */
export async function openNew(project: Project = newProject(), { discard = false } = {}): Promise<Opened> {
  if (!(await autosave.flush()) && !discard) return 'notSaved'
  const revision = project.order.length || project.costing ? await library.save(project, 0, WRITER).catch(() => 0) : 0
  show(project, revision, (await claim(claimName(project.id))) ?? (() => {}))
  return 'opened'
}

/** Opens a project from a file as another project, so that what is in the file can never replace what is saved here. */
export async function openCopy(project: Project, files: readonly PackedFile[], options = {}): Promise<Opened> {
  for (const { id, bytes } of files) await library.addFile(id, new Blob([bytes as BlobPart]))
  return openNew({ ...project, id: newId() }, options)
}

/** Deletes a saved project for good. False when another tab has it open. */
export async function deleteSaved(id: Id): Promise<boolean> {
  const isOpen = id === claimed
  if (isOpen) await openNew(undefined, { discard: true })
  // The one just closed takes a moment to be given back.
  const giveBack = await claim(claimName(id), isOpen ? 1000 : 0)
  if (!giveBack) return false
  try {
    const link = (await library.cards()).find((card) => card.id === id)?.linkId ?? await findLink(id).catch(() => null)
    await library.remove(id)
    if (link) await deleteLink(link, id).catch(() => {})
    removeValue(LEFT + id)
  } finally {
    giveBack()
  }
  return true
}

// The browser abandons a database write when its page closes, but finishes writeValue(). So the last change is also left
// there on the way out, and put in the library on the next visit.
const LEFT = 'left:'
interface Left { project: unknown; revision: number; writer: string }
function leave(): void {
  const waiting = autosave.unsaved()
  if (waiting) writeValue(LEFT + waiting.project.id, JSON.stringify({ ...waiting, writer: WRITER } satisfies Left))
  void autosave.flush()
}
/** Back on a page the browser had kept: it still has everything, so what it left is not needed. */
function comeBack({ persisted }: PageTransitionEvent): void {
  if (persisted) removeValue(LEFT + store.get().id)
}
async function recover(name: string): Promise<void> {
  const text = readValue(name)
  if (!text) return
  try {
    const { project: data, revision, writer } = JSON.parse(text) as Left
    const project = readProject(data)
    if (isOlder(data)) broughtUp.set(project.id, data as Project)
    try {
      await library.save(project, revision, writer)
    } catch (error) {
      if (!(error instanceof SavedElsewhere)) throw error
      const saved = await library.load(project.id)
      const isSame = JSON.stringify(saved?.project) === JSON.stringify(project)
      // A write under way when the page closed was finished after all, but without the last change.
      if (saved && !isSame && saved.writer === writer && saved.revision === revision + 1) await library.save(project, saved.revision, writer)
      // Another tab's work is in the way, so both are kept.
      else if (saved && !isSame && saved.writer !== writer) await library.save({ ...project, id: newId() }, 0, writer)
    }
  } catch (error) {
    // A copy that cannot be read is no use later either. Anything else is worth another try next time.
    if (!(error instanceof SyntaxError || error instanceof OpenError)) return
  }
  removeValue(name)
}

/** Asks the browser, once, not to clear what is saved here when it runs out of room. Firefox puts that to the person, so it waits for the first change. */
export function askToKeep(): void {
  if (readValue('askedToKeep') || !navigator.storage?.persist) return
  const stop = store.subscribe(() => {
    if (!store.undoLabel() || store.inGesture()) return
    stop()
    writeValue('askedToKeep', 'yes')
    void navigator.storage.persist().catch(() => {})
  })
}

/** Opens the project this tab had before a reload, or the latest one, or a new one if another tab has it. */
export async function start(): Promise<void> {
  addEventListener('pagehide', leave)
  addEventListener('pageshow', comeBack)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void autosave.flush() })
  // Autosave gives a project a new id when another tab saved over it.
  store.subscribe(() => {
    const { id } = store.get()
    if (claimed === null || claimed === id) return
    claimed = id
    writeTabValue('project', id)
    void claim(claimName(id)).then((giveBack) => {
      // Another project may have been opened meanwhile.
      if (claimed !== id) return giveBack?.()
      if (!giveBack) return
      release()
      release = giveBack
    })
  })
  try {
    for (const name of valueNames(LEFT)) await recover(name)
    void library.clearUnusedFiles().catch(() => {})
    const own = readTabValue('project')
    // The page being reloaded can hold on to its project for a moment.
    if (own && await openSaved(own, { waitMs: 1000 }) === 'opened') return
    const [latest] = await library.cards()
    if (latest && await openSaved(latest.id) === 'opened') return
  } catch {
    // Storage is unavailable: start with a new project.
  }
  await openNew()
}
