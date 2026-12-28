// A simulated day of the zones of a Microtransit result, for the map to play. It is worked out when someone asks to see it, and is not
// saved with the project.
import { questionOf } from './analyses/index.ts'
import type { MicrotransitQuestion, SimulatedDay } from './data/microtransit.ts'
import { dayShown } from './project/microtransit.ts'
import type { Id, MicrotransitResult, Project } from './project/types.ts'
import { createStore } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

interface Replay {
  /** Null while the trips are worked out. */
  one: { id: Id; day: SimulatedDay | null } | null
  /** Minutes after midnight, while the map plays it. */
  at: number | null
  /** The result whose day could not be shown. */
  failed: Id | null
}
export const replay = createStore<Replay>({ one: null, at: null, failed: null })
/** What the map shows of the day before it goes back to the result. */
export const PLAY_MS = 5000

export const endReplay = (): void => replay.set({ one: null, at: null })
/** The typical case with the vehicles that the answer has, on the first of the days that it was worked out from. */
export async function playDay(project: Project, result: MicrotransitResult): Promise<void> {
  const question = questionOf(project, result) as MicrotransitQuestion | null
  if (!question || !result.output) return
  const { output, id } = result
  const day = dayShown(output)
  const one = { id, day: null }
  replay.set({ one, at: null, failed: null })
  try {
    const found = await run('simulatedDay', { ...question, day, vehicles: question.zones.map((zone) => output.zones.find((own) => own.id === zone.id)?.cases[1]?.[day]?.vehicles ?? null) }, { slot: 'replay' })
    if (replay.get().one !== one) return
    if ('output' in found && found.output.trips.length) replay.set({ one: { id, day: found.output }, at: found.output.from })
    else replay.set({ one: null, failed: id })
  } catch (error) {
    if (isCanceled(error)) return
    console.error(error)
    if (replay.get().one === one) replay.set({ one: null, failed: id })
  }
}
