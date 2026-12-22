// Saves the open project shortly after each change.
import { newId } from './create.ts'
import { SavedElsewhere, type Library } from './library.ts'
import type { ProjectStore } from './store.ts'
import type { Project } from './types.ts'

export type SaveStatus = 'saved' | 'saving' | 'notSaved'
export interface Autosave {
  status: () => SaveStatus
  subscribe: (listener: () => void) => () => void
  /** Call after opening another project in the store. A new one is not saved until it is changed. */
  opened: (revision: number) => void
  /** Saves now if anything is waiting. False when it could not. */
  flush: () => Promise<boolean>
  /** What is not saved yet, and the revision it would replace. */
  unsaved: () => { project: Project; revision: number } | null
}

const DELAY_MS = 500
const RETRY_MS = 15_000

export function createAutosave(store: ProjectStore, library: Pick<Library, 'save'>, revision = 0, delayMs = DELAY_MS, writer?: string): Autosave {
  let safe: Project = store.get()
  let status: SaveStatus = 'saved'
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<boolean> | null = null
  const listeners = new Set<() => void>()

  function show(next: SaveStatus): void {
    if (next === status) return
    status = next
    for (const listener of [...listeners]) listener()
  }
  function wait(ms: number): void {
    clearTimeout(timer)
    // One save, then another wait if there is more, so a long drag is not saved over and over.
    timer = setTimeout(() => { if (!saving && store.get() !== safe) void begin() }, ms)
  }
  async function save(): Promise<boolean> {
    const project = store.get()
    try {
      const saved = await library.save(project, revision, writer)
      // Another project may have been opened while this one was being written.
      if (store.get().id !== project.id) return true
      revision = saved
      safe = project
      if (store.get() === project) show('saved')
      else wait(delayMs)
      return true
    } catch (error) {
      if (store.get().id !== project.id) return true
      if (error instanceof SavedElsewhere) {
        revision = 0
        store.setId(newId())
        return save()
      }
      show('notSaved')
      wait(RETRY_MS)
      return false
    }
  }
  const begin = () => saving = save().finally(() => { saving = null })
  async function flush(): Promise<boolean> {
    for (;;) {
      if (saving) {
        await saving
        continue
      }
      clearTimeout(timer)
      if (store.get() === safe) return true
      if (!(await begin())) return false
    }
  }

  store.subscribe(() => {
    if (store.get() === safe) {
      if (!saving) { clearTimeout(timer); show('saved') }
      return
    }
    if (status === 'saved') show('saving')
    wait(delayMs)
  })

  return {
    status: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    opened(next) {
      clearTimeout(timer)
      revision = next
      safe = store.get()
      show('saved')
    },
    flush,
    unsaved: () => (store.get() === safe ? null : { project: store.get(), revision }),
  }
}
