// Which transit routes carry the requirement of ADA complementary paratransit (49 CFR 37.121 and 37.131).
import { isInside } from './microtransit.ts'
import { feedKey, isFeed } from './routes.ts'
import type { AdaAreaResult, AdaStatus, LngLat, Mode, Parts, Project, RouteKey } from './types.ts'

/** The rule exempts commuter rail, intercity rail and commuter bus. Of those, only commuter rail is a mode here. */
export const usualAda = (mode: Mode): AdaStatus => (mode === 'commuterRail' ? 'exempt' : 'required')

export function adaOf({ transitRoutes, layers }: Pick<Project, 'transitRoutes' | 'layers'>, key: RouteKey, mode: Mode): AdaStatus {
  const inFeed = feedKey(key)
  const layer = inFeed && layers[inFeed.layerId]
  const own = !inFeed ? transitRoutes[key]?.ada : layer && isFeed(layer) ? layer.source.ada?.[inFeed.id] : undefined
  return own ?? usualAda(mode)
}

/** Only what differs from the usual is saved. */
export function setAda(draft: Project, key: RouteKey, mode: Mode, status: AdaStatus): void {
  const isUsual = status === usualAda(mode)
  const inFeed = feedKey(key)
  if (!inFeed) {
    const route = draft.transitRoutes[key]
    if (!route) return
    if (isUsual) delete route.ada
    else route.ada = status
    return
  }
  const layer = draft.layers[inFeed.layerId]
  if (!isFeed(layer)) return
  const { [inFeed.id]: _, ...others } = layer.source.ada ?? {}
  const next = isUsual ? others : { ...others, [inFeed.id]: status }
  if (Object.keys(next).length) layer.source.ada = next
  else delete layer.source.ada
}

/** Degrees past the edge of a gap, about 200 feet: more than the outlines are thinned by. */
const PAST = 0.0006
/** What two areas that are compared are called: by network, by distance, or by both. */
export function adaSides({ inputs, output }: Pick<AdaAreaResult, 'inputs' | 'output'>): [string, string] {
  const [was, is] = [output?.before?.miles, output?.miles]
  if (was === is) return ['Existing', 'Proposed']
  return inputs.network === 'compare' ? [`Existing, ${was} mi`, `Proposed, ${is} mi`] : [`${was} mi`, `${is} mi`]
}
/** The corridors around a gap that the area fills, by their place in the list. */
export function aroundGap([edge = []]: Parts[number], corridors: readonly Parts[]): number[] {
  const beside = edge.flatMap(([lng, lat]): LngLat[] => [[lng + PAST, lat], [lng - PAST, lat], [lng, lat + PAST], [lng, lat - PAST]]).filter((at) => !isInside([[edge]], at))
  return corridors.flatMap((parts, i) => (beside.some((at) => isInside(parts, at)) ? [i] : []))
}
