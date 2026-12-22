// Sends pending legs of route features along streets, whichever change left them so: a drag, a merge, an undo, or closing
// the project before the answer came. An answer never becomes an undo step of its own.
import type { LngLat } from '../engines/paths.ts'
import { endsOf, fillLeg, type Legs } from './shape.ts'
import type { ProjectStore } from './store.ts'
import { followedStreets } from './transit.ts'

export type Ends = [LngLat, LngLat]
/** Null when there is no way. Fails when nothing answers. */
export type FindWay = (from: LngLat, to: LngLat) => Promise<LngLat[] | null>
/** Something with route features in it. */
export interface LegSource {
  waiting: () => Ends[]
  fill: (ends: Ends, way: readonly LngLat[] | null) => void
}
export interface LegFollower {
  /** Also looks after these legs. Call look() whenever they change. */
  add: (source: LegSource) => () => void
  look: () => void
  /** Asks again for everything that failed. */
  retry: () => void
  dismiss: () => void
}

export const waitingIn = (feature: Legs): Ends[] => (feature.pending ?? []).map((leg) => endsOf(feature, leg))

export function followLegs(find: FindWay, show: (status: 'waiting' | 'failed' | null) => void): LegFollower {
  const sources = new Set<LegSource>()
  const asking = new Set<string>()
  const failed = new Set<string>()
  let isDismissed = false

  const waiting = () => new Map([...sources].flatMap((source) => source.waiting().map((ends) => [String(ends), ends] as const)))
  function look(): void {
    const now = waiting()
    for (const [key, ends] of now) if (!asking.has(key) && !failed.has(key)) void ask(key, ends)
    const keys = [...now.keys()]
    show(keys.some((key) => asking.has(key)) ? 'waiting' : !isDismissed && keys.some((key) => failed.has(key)) ? 'failed' : null)
  }
  async function ask(key: string, ends: Ends): Promise<void> {
    asking.add(key)
    try {
      const way = await find(...ends)
      for (const source of [...sources]) source.fill(ends, way)
    } catch {
      failed.add(key)
      isDismissed = false
    }
    asking.delete(key)
    look()
  }

  return {
    add(source) {
      sources.add(source)
      look()
      return () => {
        sources.delete(source)
        look()
      }
    },
    look,
    retry() {
      failed.clear()
      look()
    },
    dismiss() {
      isDismissed = true
      look()
    },
  }
}

/** The route features of the open project. During a drag nothing is asked: every move would ask again. */
export function followProject(follower: LegFollower, store: ProjectStore): () => void {
  const routes = () => Object.values(store.get().features).filter((feature) => feature.type === 'route')
  const remove = follower.add({
    waiting: () => (store.inGesture() ? [] : routes().flatMap(waitingIn)),
    fill(ends, way) {
      const filled = routes().flatMap((route) => fillLeg(route, ends, way) ?? [])
      if (!filled.length) return
      store.derive((draft) => {
        for (const route of filled) {
          draft.features[route.id] = route
          if (!route.pending) followedStreets(draft, route.id)
        }
      })
    },
  })
  const stop = store.subscribe(follower.look)
  return () => {
    stop()
    remove()
  }
}
