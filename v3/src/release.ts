// Gives memory back: what no project layer uses any more, and the whole worker while the tab is in the background. All of it is
// read again from the browser's storage when it is needed, as after Undo.
import { releaseFeeds } from './feeds.ts'
import { releaseData } from './layerData.ts'
import type { Id } from './project/types.ts'
import { store } from './session.ts'
import { rest, run } from './worker/run.ts'

/** Undo soon after a layer was removed finds everything still there. */
const AFTER_MS = 20_000
/** In the background this long, a tab gives back what its worker holds. */
const HIDDEN_MS = 5 * 60_000

const filesOf = (): Set<Id> => new Set(Object.values(store.get().layers).map(({ source }) => source.fileId))
export function releaseUnused(): void {
  const used = filesOf()
  releaseData(used)
  releaseFeeds(used)
  void run('releaseFeeds', { used: [...used] }).catch(() => {})
}

export function followUse(): void {
  let before = { layers: store.get().layers, files: filesOf() }
  let later: ReturnType<typeof setTimeout> | undefined
  store.subscribe(() => {
    const { layers } = store.get()
    if (layers === before.layers) return
    const files = filesOf()
    const isGone = [...before.files].some((id) => !files.has(id))
    before = { layers, files }
    if (!isGone) return
    clearTimeout(later)
    later = setTimeout(releaseUnused, AFTER_MS)
  })
  let hidden: ReturnType<typeof setTimeout> | undefined
  document.addEventListener('visibilitychange', () => {
    clearTimeout(hidden)
    if (!document.hidden) return
    const now = () => { if (!rest()) hidden = setTimeout(now, HIDDEN_MS) }
    hidden = setTimeout(now, HIDDEN_MS)
  })
}
