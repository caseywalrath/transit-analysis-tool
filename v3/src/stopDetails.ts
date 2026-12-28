// What is around the stop that is chosen: the stops before and after it, the closest others and what riders can change to. Asked for when
// it is chosen, and not saved with the project.
import { stopQuestion } from './analyses/index.ts'
import type { StopDetails, StopQuestion } from './data/stops.ts'
import type { DayType, Project, StopKey } from './project/types.ts'
import { createStore } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

export interface StopAnswered { question: StopQuestion; /** Null while it is worked out. */ details: StopDetails | null; hasFailed: boolean }
export const stopAnswered = createStore<{ one: StopAnswered | null }>({ one: null })
let stop = new AbortController()

/** Asks unless it was asked last. */
export async function askStop(project: Project, key: StopKey, day: DayType): Promise<void> {
  const question = stopQuestion(project, key, day)
  const last = stopAnswered.get().one
  if (last && !last.hasFailed && JSON.stringify(last.question) === JSON.stringify(question)) return
  stop.abort()
  const own = stop = new AbortController()
  // Those of the stop before it would be wrong. Those of the same stop are nearly right.
  stopAnswered.set({ one: { question, details: last?.question.key === key ? last.details : null, hasFailed: false } })
  try {
    const answer = await run('stopDetails', question, { signal: own.signal })
    if (own === stop) stopAnswered.set({ one: { question, details: 'output' in answer ? answer.output : null, hasFailed: !('output' in answer) } })
  } catch (error) {
    if (isCanceled(error)) return
    console.error(error)
    if (own === stop) stopAnswered.set({ one: { question, details: null, hasFailed: true } })
  }
}
