// What can be done to the transit routes in a feed.
import { stopRecordsOf } from '../costingLink.ts'
import { openedFeed } from '../feeds.ts'
import { addCopy } from '../project/copyRoute.ts'
import { partsOf } from '../project/network.ts'
import { isFeed, routeKey } from '../project/routes.ts'
import type { FeedSource, Id, RouteKey, ShapesSource } from '../project/types.ts'
import { store } from '../session.ts'
import { createStore, select } from '../view.ts'
import { isCanceled } from '../worker/client.ts'
import { run } from '../worker/run.ts'

/** Hidden ones are only off the map. */
export function toggleFeedRoutes(layerId: Id, routeIds: readonly string[], hidden: boolean): void {
  store.edit(hidden ? 'Hide' : 'Show', (draft) => {
    const source = draft.layers[layerId]!.source as FeedSource
    const others = (source.hiddenRouteIds ?? []).filter((id) => !routeIds.includes(id))
    const next = hidden ? [...others, ...routeIds] : others
    if (next.length) source.hiddenRouteIds = next
    else delete source.hiddenRouteIds
  })
}

/** The same for named places of a layer from OpenStreetMap. */
export function togglePlaces(layerId: Id, names: readonly string[], hidden: boolean): void {
  store.edit(hidden ? 'Hide' : 'Show', (draft) => {
    const source = draft.layers[layerId]!.source as ShapesSource
    const others = (source.hiddenPlaces ?? []).filter((name) => !names.includes(name))
    const next = hidden ? [...others, ...names] : others
    if (next.length) source.hiddenPlaces = next
    else delete source.hiddenPlaces
  })
}

/** The transit route that is being copied, or could not be. */
export const copying = createStore<{ key: RouteKey | null; failed: boolean }>({ key: null, failed: false })
/** Draws a feed's transit route as one that can be changed, and selects it. */
export async function copyFeedRoute(layerId: Id, routeId: string): Promise<void> {
  const key = routeKey(layerId, routeId)
  copying.set({ key, failed: false })
  try {
    await copyIt(layerId, routeId)
    if (copying.get().key === key) copying.set({ key: null })
  } catch (error) {
    if (isCanceled(error)) return
    console.error(error)
    copying.set({ key, failed: true })
  }
}
async function copyIt(layerId: Id, routeId: string): Promise<void> {
  const { layers, study } = store.get()
  const layer = layers[layerId]
  const route = isFeed(layer) && openedFeed(layer)?.routes.find(({ id }) => id === routeId)
  if (!route || !isFeed(layer)) return
  const { fileId, dates } = layer.source
  const plan = await run('copyRoute', { fileId, routeId, dates, parts: partsOf(study) }, { slot: 'copyRoute' })
  const now = store.get().layers[layerId]
  if (!isFeed(now)) return
  if (!plan?.directions.length) throw new Error('It has no trips on those dates')
  let made: Id = ''
  store.edit('Copy transit route', (draft) => { made = addCopy(draft, now, route, plan, stopRecordsOf(store.get(), layerId)) })
  select([made])
}
