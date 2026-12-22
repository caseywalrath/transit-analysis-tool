// The open project, where it is saved, and which project a tab starts with.
import { createAutosave } from './project/autosave.ts'
import { newProject } from './project/create.ts'
import { openLibrary, SavedElsewhere } from './project/library.ts'
import { OpenError, readProject } from './project/open.ts'
import { createProjectStore } from './project/store.ts'
import type { Id, Project } from './project/types.ts'
import { claim, readTabValue, readValue, removeValue, valueNames, writeTabValue, writeValue } from './storage.ts'

export const library = openLibrary()
export const store = createProjectStore(newProject())
export const autosave = createAutosave(store, library)

const claimName = (id: Id) => `project:${id}`
/** Gives the open project back for other tabs to use. */
let release = () => {}
let claimed: Id | null = null

function show(project: Project, revision: number, giveBack: () => void): void {
  release()
  release = giveBack
  claimed = project.id
  store.open(project)
  autosave.opened(revision)
  writeTabValue('project', project.id)
}

/** Opens a saved project. False when it is open in another tab or no longer exists. */
export async function openSaved(id: Id, waitMs = 0): Promise<boolean> {
  if (id === claimed) return true
  const giveBack = await claim(claimName(id), waitMs)
  if (!giveBack) return false
  try {
    await autosave.flush()
    const saved = await library.load(id)
    if (saved) {
      show(saved.project, saved.revision, giveBack)
      return true
    }
  } catch (error) {
    giveBack()
    throw error
  }
  giveBack()
  return false
}

/** Opens a project that is not saved yet: a new one, or one read from a file. An empty one is saved once something is in it. */
export async function openNew(project: Project = newProject()): Promise<void> {
  await autosave.flush()
  const revision = project.order.length ? await library.save(project, 0).catch(() => 0) : 0
  show(project, revision, (await claim(claimName(project.id))) ?? (() => {}))
}

// The browser abandons a database write when its page closes, but finishes writeValue(). So the last change is also left
// there on the way out, and put in the library on the next visit.
const LEFT = 'left:'
function leave(): void {
  const waiting = autosave.unsaved()
  if (waiting) writeValue(LEFT + waiting.project.id, JSON.stringify(waiting))
  void autosave.flush()
}
async function recover(): Promise<void> {
  for (const name of valueNames(LEFT)) {
    try {
      const { project, revision } = JSON.parse(readValue(name) ?? '') as { project: unknown; revision: number }
      await library.save(readProject(project), revision)
    } catch (error) {
      // The write finished after all, or the copy cannot be read. Anything else is worth another try next time.
      if (!(error instanceof SavedElsewhere || error instanceof SyntaxError || error instanceof OpenError)) continue
    }
    removeValue(name)
  }
}

/** Opens the project this tab had before a reload, or the latest one, or a new one if another tab has it. */
export async function start(): Promise<void> {
  addEventListener('pagehide', leave)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void autosave.flush() })
  // Autosave gives a project a new id when another tab saved over it.
  store.subscribe(() => {
    const { id } = store.get()
    if (claimed === null || claimed === id) return
    claimed = id
    writeTabValue('project', id)
    void claim(claimName(id)).then((giveBack) => { if (giveBack) { release(); release = giveBack } })
  })
  try {
    await recover()
    const own = readTabValue('project')
    // The page being reloaded can hold on to its project for a moment.
    if (own && await openSaved(own, 1000)) return
    const [latest] = await library.cards()
    if (latest && await openSaved(latest.id)) return
  } catch {
    // Storage is unavailable or the project is damaged: start with a new one and leave the old one where it is.
  }
  await openNew()
}
