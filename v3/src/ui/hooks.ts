import { useEffect, useSyncExternalStore } from 'react'
import { drawSettings } from '../drawSettings.ts'
import type { FeedFigures } from '../engines/gtfs/figures.ts'
import { askFigures, feeds, readFeed, type OpenedFeed } from '../feeds.ts'
import { reads } from '../layerData.ts'
import { nearby } from '../nearby.ts'
import { feedsIn, type FeedLayer } from '../project/routes.ts'
import type { Project } from '../project/types.ts'
import { results } from '../results.ts'
import { autosave, store } from '../session.ts'
import { theme } from '../theme.ts'
import { shownMoment, timeline, type Shown } from '../timeline.ts'
import { view, type Store, type View } from '../view.ts'
import { updated } from '../worker/run.ts'

/** Follows part of the project. `pick` must return a value already in the project, not a new object. */
export const useProject = <T>(pick: (project: Project) => T): T => useSyncExternalStore(store.subscribe, () => pick(store.get()))
export const useSaveStatus = () => useSyncExternalStore(autosave.subscribe, autosave.status)
/** Follows part of the view, with the same rule for `pick`. */
export const useView = <T>(pick: (current: View) => T): T => useSyncExternalStore(view.subscribe, () => pick(view.get()))
/** Follows one of the small stores. */
export const useStore = <T>(of: Store<T>): T => useSyncExternalStore(of.subscribe, of.get)
/** What the timeline of an ADA service area is at. Null while it does not show. */
export function useMoment(): Shown | null {
  useStore(timeline)
  useView(({ moment }) => moment)
  useView(({ tool }) => tool)
  return shownMoment(useProject((project) => project))
}
export const useNearby = () => useSyncExternalStore(nearby.subscribe, nearby.get)
export const useResults = () => useSyncExternalStore(results.subscribe, results.get)
/** Whether the page has to be loaded again to work out anything. */
export const useUpdated = () => useSyncExternalStore(updated.subscribe, updated.get)
export const useFeeds = () => useSyncExternalStore(feeds.subscribe, feeds.get)
/** Undefined while it is being read, null when it cannot be. */
export function useFeed({ source: { fileId } }: FeedLayer): OpenedFeed | null | undefined {
  useEffect(() => { void readFeed(fileId).catch(console.error) }, [fileId])
  return useFeeds().opened[fileId]
}
/** What its transit routes and stops amount to on its dates. While those of new dates are worked out, the ones before. */
export function useFigures(layers: readonly FeedLayer[]): (FeedFigures | null)[] {
  const project = useProject((current) => current)
  const { dayParts, cost: { layover } } = project.study
  useEffect(() => { for (const layer of layers) void askFigures(project, layer).catch(console.error) }, [dayParts, layover.percent, JSON.stringify(layers.map(({ source: { fileId, dates } }) => [fileId, dates]))])
  const { figures } = useFeeds()
  return layers.map(({ source }) => figures[source.fileId]?.found ?? null)
}
/** Reads every feed of the project, for names out of them. */
export function useAllFeeds(): FeedLayer[] {
  const project = useProject((current) => current)
  const all = feedsIn(project)
  useEffect(() => { for (const { source } of all) void readFeed(source.fileId).catch(console.error) }, [all.map(({ source }) => source.fileId).join()])
  useFeeds()
  return all
}
/** Changes when the shapes of another layer were read. */
export const useReads = () => useSyncExternalStore(reads.subscribe, () => reads.get().count)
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
