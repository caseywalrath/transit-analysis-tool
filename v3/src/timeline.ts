// The area in service at every time of day, for the ADA service area that is selected. Worked out once its answer is there, and kept
// here rather than in the project, since the shapes of three days are larger than most projects.
import { questionOf } from './analyses/index.ts'
import { shownResult } from './analyses/looks.ts'
import type { AdaQuestion, AdaStep, AdaTimes } from './data/adaArea.ts'
import { isBoth } from './data/answering.ts'
import type { FileShape } from './engines/files/shapes.ts'
import { hashOf } from './engines/hash.ts'
import { unpack } from './engines/packed.ts'
import { DAY_TYPES, type DayType } from './engines/schedule.ts'
import { timeLabel } from './format.ts'
import { asAnswered } from './project/asAnswered.ts'
import { CHANGED } from './project/changes.ts'
import { resultHidden } from './project/studyAreas.ts'
import type { AdaAreaResult, Id, Parts, Project, Unanswered } from './project/types.ts'
import { results } from './results.ts'
import { store } from './session.ts'
import { createStore, view } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

export type TimesByDay = Partial<Record<DayType, AdaTimes>>
export interface Timeline {
  /** The result that it is of. Null while none is selected, or while its times would not match its answer. */
  id: Id | null
  days: TimesByDay
  /** How much of the day being worked on is done, 0 to 1. */
  progress: number
  problem: Unanswered | 'crashed' | null
}
const NOT_YET: TimesByDay = {}
const NONE: Timeline = { id: null, days: NOT_YET, progress: 0, problem: null }
export const timeline = createStore<Timeline>(NONE)

/** Of the last results looked at. `asked` tells whether the times are still those of a result. */
const known = new Map<Id, { asked: string; days: TimesByDay }>()
const MOST_KNOWN = 3
let running: { id: Id; asked: string; day: DayType; stop: AbortController } | null = null
/** Questions are long, so each is only put together once for each answer. */
let last: { result: AdaAreaResult; inputsHash: string; question: ReturnType<typeof questionFor>; asked: string } | null = null
let failed: { asked: string; problem: Unanswered | 'crashed' } | null = null

/** What decides the times: not which hours the answer is for. */
function questionFor(project: Project, result: AdaAreaResult, day: DayType) {
  const question = questionOf(project, result)
  if (!question) return null
  const at = (one: AdaQuestion) => ({ ...one, hours: null, peaks: [], day })
  return isBoth(question) ? { existing: at(question.existing), proposed: at(question.proposed) } : at(question)
}

/** The result whose timeline shows. */
function shownNow(project: Project): AdaAreaResult | null {
  const { selected } = view.get()
  const result = selected.length === 1 ? project.results[selected[0]!] : undefined
  return result?.kind === 'adaArea' && result.output && !resultHidden(project, result) && !results.get().kept.has(result.id) ? result : null
}

/** Whether some result is on its way. Not one that waits for someone to say so, failed or is hidden. */
function othersWait(project: Project): boolean {
  const { stale, waiting, problems } = results.get()
  return [...stale].some((id) => !waiting.has(id) && !problems[id] && project.results[id] && !resultHidden(project, project.results[id]))
}

function halt(): void {
  running?.stop.abort()
  running = null
}
function update(): void {
  const project = store.get()
  for (const id of known.keys()) if (!project.results[id]) known.delete(id)
  const result = shownNow(project)
  if (!result) {
    halt()
    if (timeline.get().id) timeline.set(NONE)
    return dropBand()
  }
  const { id, inputsHash } = result
  // Until the new answer is there, the times are those of the old one, as everything else in the panel.
  const isOld = results.get().stale.has(id)
  if (!isOld && (last?.result.id !== id || last.result.output !== result.output || last.inputsHash !== inputsHash)) {
    const question = questionFor(project, asAnswered(result) as AdaAreaResult, 'weekday')
    // Figures that were missing and then came are asked for again here too.
    const { residents, jobs } = result.output!.counts
    last = { result, inputsHash, question, asked: hashOf(JSON.stringify([question, residents.value === null, jobs.value === null])) }
  }
  const asked = isOld ? known.get(id)?.asked ?? '' : last!.asked
  if (!isOld && known.get(id)?.asked !== asked) {
    known.delete(id)
    known.set(id, { asked, days: NOT_YET })
    for (const old of [...known.keys()].slice(0, Math.max(0, known.size - MOST_KNOWN))) known.delete(old)
  }
  const days = known.get(id)?.days ?? NOT_YET
  const { day } = view.get().moment
  // The day that shows comes first, then the others.
  const next = [day, ...DAY_TYPES].find((one) => !days[one])
  // Every other result comes first: they share one worker, and one that takes long stops keeping itself up to date.
  const isBusy = isOld || othersWait(project)
  if (running && (isBusy || running.id !== id || running.asked !== asked || (next === day && running.day !== day))) halt()
  const problem = failed?.asked === asked ? failed.problem : null
  timeline.set({ id, days, problem, ...((timeline.get().id !== id || !running) && { progress: 0 }) })
  if (!isBusy && next && !running && !problem) void begin(id, asked, next)
  dropBand()
}
async function begin(id: Id, asked: string, day: DayType): Promise<void> {
  const { question } = last!
  if (!question) return
  const own = running = { id, asked, day, stop: new AbortController() }
  const at = <One extends object>(one: One) => ({ ...one, day })
  try {
    const answer = await run('adaTimes', 'existing' in question ? { existing: at(question.existing), proposed: at(question.proposed) } : at(question), {
      signal: own.stop.signal, onProgress: (progress) => { if (running === own && day === view.get().moment.day) timeline.set({ progress }) },
    })
    if (running !== own) return
    if ('output' in answer) known.set(id, { asked, days: { ...known.get(id)?.days, [day]: answer.output } })
    else failed = { asked, problem: answer.problem }
  } catch (error) {
    if (isCanceled(error) || running !== own) return
    console.error(error)
    failed = { asked, problem: 'crashed' }
  }
  running = null
  update()
}
export function retryTimeline(): void {
  failed = null
  update()
}

/** A class of the time that shows can be chosen in the legend. It goes when the timeline does. */
function dropBand(): void {
  const { band } = view.get()
  const result = band && store.get().results[band.id]
  if (result?.kind === 'adaArea' && shownMoment(store.get())?.result.id !== band!.id && band!.at >= shownResult(result).classes.length) view.set({ band: null })
}

export interface Shown {
  result: AdaAreaResult
  day: DayType
  at: number
  /** Null until it is worked out, and then the map shows the peak extent as usual. */
  step: AdaStep | null
  /** Whether the map shows the corridors of some transit routes in its place. */
  isCovered?: true
}
export const stepAt = (times: AdaTimes | undefined, at: number): AdaStep | null => times?.steps.find(({ from, to }) => at >= from && at < to) ?? null
/** What the timeline is at. Null while it does not show, as while something is drawn. */
export function shownMoment(project: Project = store.get()): Shown | null {
  const { id, days } = timeline.get()
  const result = id ? project.results[id] : undefined
  const { moment: { day, at }, tool } = view.get()
  return result?.kind === 'adaArea' && result.output && tool === 'select' ? { result, day, at, step: stepAt(days[day], at) } : null
}
const shapes = new WeakMap<AdaStep, Parts[]>()
/** Its areas on the map. */
export function shapesOf(step: AdaStep): Parts[] {
  let found = shapes.get(step)
  if (!found) shapes.set(step, (found = step.shapes.map(unpack)))
  return found
}
/** For a map file: every stretch of the day that the timeline is at. */
export function stepsOut(id: Id): FileShape[] {
  const moment = shownMoment()
  if (moment?.result.id !== id) return []
  const { result: { name }, day } = moment
  return (timeline.get().days[day]?.steps ?? []).flatMap((step) => shapesOf(step).flatMap((parts, i): FileShape[] => {
    const about = { type: 'Result', part: 'in service', day, from: timeLabel(step.from), to: timeLabel(step.to) }
    const size = Number((step.changedSqMi?.[i] ?? step.now.sqMi).toFixed(4))
    return parts.length ? [{ geometry: { type: 'polygon', parts }, name, fields: { ...about, ...(step.changedSqMi && { change: CHANGED.adaArea[i]! }), sq_miles: size } }] : []
  }))
}

/** Follows the selection and the results from now on. */
export function followTimeline(): void {
  for (const { subscribe } of [store, view, results]) subscribe(update)
  update()
}
