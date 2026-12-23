import { useSyncExternalStore } from 'react'
import { drawSettings } from '../drawSettings.ts'
import { nearby } from '../nearby.ts'
import type { Project } from '../project/types.ts'
import { results } from '../results.ts'
import { autosave, store } from '../session.ts'
import { theme } from '../theme.ts'
import { view, type View } from '../view.ts'

/** Follows part of the project. `pick` must return a value already in the project, not a new object. */
export const useProject = <T>(pick: (project: Project) => T): T => useSyncExternalStore(store.subscribe, () => pick(store.get()))
export const useSaveStatus = () => useSyncExternalStore(autosave.subscribe, autosave.status)
/** Follows part of the view, with the same rule for `pick`. */
export const useView = <T>(pick: (current: View) => T): T => useSyncExternalStore(view.subscribe, () => pick(view.get()))
export const useNearby = () => useSyncExternalStore(nearby.subscribe, nearby.get)
export const useResults = () => useSyncExternalStore(results.subscribe, results.get)
export const useDrawSettings = () => useSyncExternalStore(drawSettings.subscribe, drawSettings.get)
export const useTheme = () => useSyncExternalStore(theme.subscribe, () => theme.get().theme)
export const useUndoLabel = () => useSyncExternalStore(store.subscribe, store.undoLabel)
export const useRedoLabel = () => useSyncExternalStore(store.subscribe, store.redoLabel)

/** Follows a media query. */
export const useMedia = (query: string): boolean =>
  useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => matchMedia(query).matches,
  )
