// The trip to a spot that is clicked in a Travelshed by transit. Worked out for each click, and not saved with the project.
import { questionOf } from './analyses/index.ts'
import { isBoth } from './data/answering.ts'
import type { TripAsked, TripFound } from './data/tripTo.ts'
import { placesOf } from './project/travelshed.ts'
import type { Id, LngLat, Project, ReachResult, Result } from './project/types.ts'
import { store } from './session.ts'
import { createStore, view } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

export interface TripShown { id: Id; spot: LngLat; /** Null while it is worked out. */ found: TripFound | null; hasFailed: boolean }
export const tripShown = createStore<{ one: TripShown | null }>({ one: null })
/** What the trip was asked about, so that it goes when that changes. */
let asked: { result: ReachResult; rows: readonly number[] } | null = null
export const endTrip = (): void => { asked = null; tripShown.set({ one: null }) }

/** Whether its trips go from the spot to its places. */
export const isTripTo = ({ results }: Project, id: Id): boolean => { const one = results[id]; return one?.kind === 'reach' && !!one.inputs.to }
export const hasTrips = (result: Result | undefined): result is ReachResult => result?.kind === 'reach' && !!result.inputs.transit && !!result.output
/** From the places that are chosen in the table, or else from whichever gets there first. */
export async function askTrip(project: Project, result: ReachResult, spot: LngLat, rows: readonly number[]): Promise<void> {
  const question = questionOf(project, result)
  if (!question) return endTrip()
  const chosen = new Set(rows.flatMap((row) => placesOf(result)[row] ?? []))
  const own = (one: object): TripAsked => { const { places, stops, to, transit } = one as TripAsked; return { places: chosen.size ? places.filter(({ id }) => chosen.has(id)) : places, stops, ...(to && { to }), transit } }
  const one: TripShown = { id: result.id, spot, found: null, hasFailed: false }
  asked = { result, rows }
  tripShown.set({ one })
  try {
    const answer = await run('tripTo', { question: isBoth(question) ? { existing: own(question.existing), proposed: own(question.proposed) } : own(question), spot }, { slot: 'tripTo' })
    if (tripShown.get().one === one) tripShown.set({ one: { ...one, found: 'output' in answer ? answer.output : null, hasFailed: !('output' in answer) } })
  } catch (error) {
    if (isCanceled(error)) return
    console.error(error)
    if (tripShown.get().one === one) tripShown.set({ one: { ...one, hasFailed: true } })
  }
}
/** Ends it once its result has another answer or is no longer what is chosen. */
export function followTrip(): () => void {
  const check = () => {
    if (!asked) return
    const [result, { selected, shapes }] = [store.get().results[asked.result.id], view.get()]
    if (selected.join() !== asked.result.id || shapes.join() !== asked.rows.join() || result?.output !== asked.result.output || result.inputs !== asked.result.inputs) endTrip()
  }
  const stops = [store.subscribe(check), view.subscribe(check)]
  return () => { for (const stop of stops) stop() }
}
