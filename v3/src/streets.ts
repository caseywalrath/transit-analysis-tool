// Sends changed legs of a saved route feature along streets. The change itself is already made, with straight legs; the
// answer joins the same undo step.
import { wayBetween } from './data/streetRouting.ts'
import { endsOf, setLeg } from './project/shape.ts'
import type { Id, LngLat, RouteFeature } from './project/types.ts'
import { store } from './session.ts'
import { view } from './view.ts'

interface Ask { id: Id; ends: [LngLat, LngLat] }
let waiting = 0
let failed: Ask[] = []

export function askStreets(id: Id, legs: readonly number[]): void {
  const feature = store.get().features[id]
  if (feature?.type === 'route') for (const leg of legs) void ask({ id, ends: endsOf(feature, leg) })
}
export function retryStreets(): void {
  const again = failed
  failed = []
  for (const one of again) void ask(one)
}
/** Forgets legs that failed, leaving them straight. */
export function dismissStreets(): void {
  failed = []
  report()
}

async function ask(one: Ask): Promise<void> {
  waiting++
  report()
  try {
    const way = await wayBetween(...one.ends)
    // By now the leg may have changed again, or be gone.
    const leg = way && legWith(one)
    if (leg !== null) store.derive((draft) => { draft.features[one.id] = setLeg(store.get().features[one.id] as RouteFeature, leg, way!) })
  } catch {
    if (legWith(one) !== null) failed.push(one)
  }
  waiting--
  report()
}
function legWith({ id, ends }: Ask): number | null {
  const feature = store.get().features[id]
  if (feature?.type !== 'route') return null
  const leg = feature.waypoints.slice(1).findIndex((_, i) => String(endsOf(feature, i)) === String(ends) && !feature.straight?.includes(i))
  return leg < 0 ? null : leg
}
const report = () => view.set({ streets: waiting ? 'waiting' : failed.length ? 'failed' : null })
