import { useSyncExternalStore } from 'react'
import type { Project } from '../project/types.ts'
import { autosave, store } from '../session.ts'

/** Follows part of the project. `pick` must return a value already in the project, not a new object. */
export const useProject = <T>(pick: (project: Project) => T): T => useSyncExternalStore(store.subscribe, () => pick(store.get()))
export const useSaveStatus = () => useSyncExternalStore(autosave.subscribe, autosave.status)
