// Holds the open project and its undo history. edit() is the only way to change a project, so undo
// cannot miss a change. Each step keeps the whole previous object; unchanged parts are shared, not copied.
import { freeze, produce } from 'immer'
import type { Id, Project } from './types.ts'

type Change = (draft: Project) => void
interface Step { label: string; project: Project }
const STEPS = 100

export interface ProjectStore {
  get: () => Project
  /** Makes one change. One undo step, or part of the current gesture. No step if nothing changed. */
  edit: (label: string, change: Change) => void
  /** Stores something computed from the project, such as a result's output. Never its own undo step. */
  derive: (change: Change) => void
  /** Starts a drag, slider move or spell of typing: every edit until endGesture() is one undo step. */
  beginGesture: (label: string) => void
  endGesture: () => void
  /** Whether a drag, slider move or spell of typing is under way. */
  inGesture: () => boolean
  /** Puts the project back as it was when the gesture began. */
  cancelGesture: () => void
  undo: () => void
  redo: () => void
  /** What undo or redo would do next, or null. */
  undoLabel: () => string | null
  redoLabel: () => string | null
  /** Makes this a separate project, in its undo history too, so undo cannot lead back to the other one. */
  setId: (id: Id) => void
  /** Opens another project, with an empty history. */
  open: (project: Project) => void
  subscribe: (listener: () => void) => () => void
}

export function createProjectStore(initial: Project): ProjectStore {
  let current = freeze(initial, true)
  let past: Step[] = []
  let future: Step[] = []
  let gesture: Step | null = null
  const listeners = new Set<() => void>()

  const notify = () => { for (const listener of [...listeners]) listener() }
  function push(step: Step): void {
    past = [...past, step].slice(-STEPS)
    future = []
  }
  function change(apply: Change): boolean {
    const next = produce(current, (draft) => { apply(draft) })
    if (next === current) return false
    current = next
    return true
  }
  function closeGesture(): void {
    if (gesture && gesture.project !== current) push(gesture)
    gesture = null
  }
  function step(from: Step[], to: Step[]): [Step[], Step[]] {
    const last = from.at(-1)
    if (!last) return [from, to]
    const undone = { label: last.label, project: current }
    current = last.project
    return [from.slice(0, -1), [...to, undone]]
  }

  return {
    get: () => current,
    edit(label, apply) {
      const before = current
      if (!change(apply)) return
      if (!gesture) push({ label, project: before })
      notify()
    },
    derive(apply) {
      const before = current
      if (!change(apply)) return
      // Keeps a gesture that has not changed anything yet from becoming a step.
      if (gesture?.project === before) gesture.project = current
      notify()
    },
    beginGesture(label) {
      closeGesture()
      gesture = { label, project: current }
    },
    endGesture() {
      closeGesture()
      notify()
    },
    inGesture: () => gesture !== null,
    cancelGesture() {
      if (!gesture) return
      current = gesture.project
      gesture = null
      notify()
    },
    undo() {
      closeGesture()
      ;[past, future] = step(past, future)
      notify()
    },
    redo() {
      closeGesture()
      ;[future, past] = step(future, past)
      notify()
    },
    undoLabel: () => (gesture && gesture.project !== current ? gesture.label : past.at(-1)?.label ?? null),
    redoLabel: () => (gesture && gesture.project !== current ? null : future.at(-1)?.label ?? null),
    setId(id) {
      const renamed = (step: Step): Step => ({ ...step, project: freeze({ ...step.project, id }) })
      const before = current
      current = freeze({ ...current, id })
      past = past.map(renamed)
      future = future.map(renamed)
      if (gesture) gesture = gesture.project === before ? { ...gesture, project: current } : renamed(gesture)
      notify()
    },
    open(project) {
      current = freeze(project, true)
      past = []
      future = []
      gesture = null
      notify()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
