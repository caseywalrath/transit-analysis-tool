// Which transit routes make each part of the ADA service area that is selected, with the corridor of each. Like its timeline, kept here
// and not in the project.
import { questionOf } from './analyses/index.ts'
import type { AdaCorridor, AdaPiece } from './data/adaArea.ts'
import { isBoth } from './data/answering.ts'
import { unpack } from './engines/packed.ts'
import { asAnswered } from './project/asAnswered.ts'
import { isInside } from './project/microtransit.ts'
import { aroundGap } from './project/ada.ts'
import type { AdaAreaResult, Id, LngLat, Parts, Project } from './project/types.ts'
import { results } from './results.ts'
import { store } from './session.ts'
import { shownMoment, type Shown } from './timeline.ts'
import { createStore, select, view } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

export interface CorridorShown extends Pick<AdaCorridor, 'key' | 'only' | 'of'> { parts: Parts; paths: LngLat[][] }
export interface Corridors {
  /** The result that they are of. Null until they are known. */
  id: Id | null
  all: readonly CorridorShown[]
  /** Those at the place that was clicked, by their place in `all`. The ones highlighted are the `shapes` of the view. */
  here: readonly number[]
  /** Whether that place is in a filled gap, so that they are the ones around it. */
  isGap: boolean
  /** The piece of what is gained or lost that was clicked, with its class. Its figures are null until they are known. */
  piece: { at: number; parts: Parts; found: AdaPiece | 'failed' | null } | null
}
const NONE: Corridors = { id: null, all: [], here: [], isGap: false, piece: null }
/** Gained and lost, among the classes. What is kept is most of the area, and has its figures in the table. */
const PIECES = [0, 2]
export const corridors = createStore<Corridors>(NONE)

let asked: { result: AdaAreaResult; stop: AbortController } | null = null
/** Where the timeline was when they were chosen. */
let chosenAt = view.get().moment
/** A place clicked before they were known. */
let waiting: { id: Id; at: LngLat } | null = null

function shownNow(project: Project): AdaAreaResult | null {
  const { selected } = view.get()
  const result = selected.length === 1 ? project.results[selected[0]!] : undefined
  return result?.kind === 'adaArea' && result.output && !results.get().stale.has(result.id) && !results.get().kept.has(result.id) ? result : null
}
/** They go with an answer. What was chosen among the old ones means nothing among others. */
function forget(): void {
  asked?.stop.abort()
  asked = null
  const { id } = corridors.get()
  if (!id) return
  const { selected, shapes } = view.get()
  corridors.set(NONE)
  if (selected[0] === id && shapes.length) view.set({ shapes: [] })
}
function update(): void {
  const result = shownNow(store.get())
  if (!result) { waiting = null; return forget() }
  if (waiting?.id !== result.id) waiting = null
  if (asked?.result.id === result.id && asked.result.output === result.output) {
    if (!corridors.get().here.length && !corridors.get().piece) return
    if (!view.get().shapes.length) corridors.set({ here: [], isGap: false, piece: null })
    // The timeline goes on with all of the area.
    else if (view.get().moment !== chosenAt) view.set({ shapes: [] })
    return
  }
  forget()
  void ask(result)
}
async function ask(result: AdaAreaResult): Promise<void> {
  const question = questionOf(store.get(), asAnswered(result) as AdaAreaResult)
  const own = asked = { result, stop: new AbortController() }
  if (!question) return
  try {
    const answer = await run('adaCorridors', question, { signal: own.stop.signal })
    if (asked !== own || !('output' in answer)) return
    corridors.set({ id: result.id, here: [], isGap: false, piece: null, all: answer.output.map(({ parts, paths, ...one }) => ({ ...one, parts: unpack(parts), paths: unpack(paths).map(([path]) => path!) })) })
    if (waiting) chooseAt(waiting.id, waiting.at)
  } catch (error) {
    if (!isCanceled(error)) console.error(error)
  }
}

/** Highlights the transit routes that make the area at a place, and asks who is in the piece of what is gained or lost there. */
export function chooseAt(id: Id, at: LngLat): void {
  const { id: known, all } = corridors.get()
  if (known !== id) { waiting = { id, at }; return }
  waiting = null
  const inside = all.flatMap(({ parts }, i) => (isInside(parts, at) ? [i] : []))
  // One whose corridor is another one in each network is there once, as it will be.
  const here = inside.filter((i) => all[i]!.of !== 'existing' || !inside.some((one) => one !== i && all[one]!.key === all[i]!.key))
  const result = store.get().results[id] as AdaAreaResult | undefined
  const output = result?.output
  const gap = here.length ? undefined : [...output?.gaps ?? [], ...output?.before?.gaps ?? []].find((part) => isInside([part], at))
  const found = gap ? aroundGap(gap, all.map(({ parts }) => parts)) : here
  chosenAt = view.get().moment
  select([id], found)
  const piece = PIECES.flatMap((one) => { const part = output?.changed?.[one]?.parts.find((own) => isInside([own], at)); return part ? [{ at: one, parts: [part], found: null }] : [] })[0] ?? null
  corridors.set({ here: found, isGap: !!gap, piece })
  if (result && piece) void askPiece(result, piece)
}
async function askPiece(result: AdaAreaResult, own: NonNullable<Corridors['piece']>): Promise<void> {
  const question = questionOf(store.get(), asAnswered(result) as AdaAreaResult)
  if (!question) return
  const { area, census } = isBoth(question) ? question.proposed : question
  const answer = await run('adaPiece', { parts: own.parts, area, census }).catch((error: unknown) => { if (!isCanceled(error)) console.error(error); return null })
  if (corridors.get().piece === own) corridors.set({ piece: { ...own, found: answer && 'output' in answer ? answer.output : 'failed' } })
}
export interface ChosenCorridors { result: AdaAreaResult; chosen: CorridorShown[] }
/** Those highlighted now. */
export function chosenCorridors(): ChosenCorridors | null {
  const { id, all } = corridors.get()
  const { selected, shapes } = view.get()
  const result = id && selected.length === 1 && selected[0] === id && shapes.length ? store.get().results[id] : undefined
  return result?.kind === 'adaArea' ? { result, chosen: shapes.flatMap((at) => all[at] ?? []) } : null
}

/** What the timeline is at, for a legend. */
export function mappedMoment(project: Project = store.get()): Shown | null {
  const moment = shownMoment(project)
  return moment && chosenCorridors() ? { ...moment, isCovered: true } : moment
}

/** Follows the selection and the results from now on. */
export function followCorridors(): void {
  for (const { subscribe } of [store, view, results]) subscribe(update)
  update()
}
