import { parentArea, resultHidden } from './project/studyAreas.ts'
// Keeps every result that can be seen up to date: whenever anything one depends on changes, it is worked out again and stored
// in the project. What waits, runs or failed is kept here, and is not saved.
import { ANALYSES, isSameAnalysis, questionOf } from './analyses/index.ts'
import { isFilled } from './analyses/looks.ts'
import { hashOf } from './engines/hash.ts'
import { feeds, keysChosen, readFeed, withPairs } from './feeds.ts'
import { wideMap } from './mapSize.ts'
import type { AnalysisKind, Id, Project, ReachByTransit, Result, ResultOf, RoutesChosen, Unanswered } from './project/types.ts'
import { listFirst } from './project/arrange.ts'
import { newId } from './project/create.ts'
import { sharingEstimated } from './commingling.ts'
import { zonesEstimated } from './microtransit.ts'
import { estimateOf, shiftEstimated } from './paratransit.ts'
import { feedsIn, hasRoutes } from './project/routes.ts'
import { saidOf } from './project/asAnswered.ts'
import { hasTrips } from './project/flows.ts'
import { manyHexagons } from './project/geography.ts'
import { hasUsualName, nameWithYear, newName } from './resultNames.ts'
import { store } from './session.ts'
import { readTabValue, removeTabValue, writeTabValue } from './storage.ts'
import { createStore, view } from './view.ts'
import { isOtherBuild, run } from './worker/run.ts'

export type ResultProblem = Unanswered | 'crashed' | 'updated'
export interface Results {
  /** Those whose answer is not the one to their question. */
  stale: ReadonlySet<Id>
  /** Those of them that are only worked out when someone says so. */
  waiting: ReadonlySet<Id>
  /** The one being worked on, once that has taken a moment. */
  working: Id | null
  /** Those that are locked with an answer that is no longer the one to their question. */
  kept: ReadonlySet<Id>
  problems: Readonly<Record<Id, ResultProblem>>
}
const NONE: Results = { stale: new Set(), waiting: new Set(), working: null, kept: new Set(), problems: {} }
export const results = createStore<Results>(NONE)

/** Raised when the calculations change, so that saved answers are worked out again. */
const METHOD = 22
/** Work quicker than this shows nothing while it lasts, so that nothing blinks. */
const QUICK_MS = 400
/** A question still being worked on after this long gives way to a newer one. Before, it finishes, so a drag shows figures along the way. */
const SLOW_MS = 3000
/** One that takes longer than this waits for someone to say so, or it would go on again after every change. */
const WAIT_MS = 5000

type Question = ReturnType<typeof questionOf>
interface Asked { result: Result; project: Project; question: Question; hash: string }
const asked = new Map<Id, Asked>()
/** Not asked again until the question changes or someone asks for it. */
const given = new Map<Id, { hash: string; problem: ResultProblem; details?: string }>()
/** The question that someone asked for the answer to, or did not want one to. */
const told = new Map<Id, { hash: string; go: boolean }>()
/** How long the last answers about the same thing took. */
const took = new Map<Id, { about: string; last: number; before: number }>()
/** The last answers of this project, so that going back to a setting shows its answer at once. The oldest goes first. */
const MOST_KEPT = 20
const kept = new Map<string, Answered>()
type Answered = NonNullable<Result['output']>
const keptAs = (kind: AnalysisKind, hash: string) => `${kind}:${hash}`
/** Whether something could not be downloaded, which another try may bring. */
const lacks = (value: unknown): boolean => typeof value === 'object' && value !== null && !ArrayBuffer.isView(value) && ('problem' in value && value.problem === 'failed' || Object.entries(value).some(([name, one]) => name !== 'parts' && name !== 'paths' && lacks(one)))
function remember(kind: AnalysisKind, hash: string, output: Answered): void {
  if (lacks(output)) return
  const name = keptAs(kind, hash)
  kept.delete(name)
  kept.set(name, output)
  for (const old of [...kept.keys()].slice(0, Math.max(0, kept.size - MOST_KEPT))) kept.delete(old)
}
let running: { id: Id; kind: AnalysisKind; hash: string; since: number; stop: AbortController; late: ReturnType<typeof setTimeout> } | null = null
let next: ReturnType<typeof setTimeout> | undefined
/** What this tab was working on, which only a crash leaves behind. The same is not started again by itself, or it would crash again. */
const WORKING = 'working'
let crashed = readTabValue(WORKING)
removeTabValue(WORKING)
const workingOn = (id: Id, hash: string) => `${projectId} ${id} ${hash}`
let projectId: Id = ''

/** Whether two projects are the same in everything a question can come from. */
const sameSources = (a: Project, b: Project) => a.features === b.features && a.transitRoutes === b.transitRoutes && a.layers === b.layers && a.study === b.study && a.order === b.order

function ask(project: Project, result: Result): Asked {
  const last = asked.get(result.id)
  if (last && last.result.kind === result.kind && last.result.inputs === result.inputs && sameSources(last.project, project)) return last
  const question = questionOf(project, result)
  const now = { result, project, question, hash: question ? hashOf(JSON.stringify([METHOD, question])) : '' }
  asked.set(result.id, now)
  return now
}

/** What a result is about, apart from how it is worked out. */
const aboutOf = ({ kind, inputs }: Result): string => JSON.stringify([kind, ...Object.entries(inputs).filter(([name]) => !KEPT.includes(name) && name !== 'day')])
/** Those that take longer with the land around the transit routes. */
type Wide = 'demand' | 'times' | 'coverage' | 'adaArea' | 'paratransit'
const WIDE: readonly AnalysisKind[] = ['demand', 'times', 'coverage', 'adaArea', 'paratransit'] satisfies Wide[]
/** What makes a map large, before it is worked out. */
export const wideOf = (project: Project, result: Result): ReturnType<typeof wideMap> => (WIDE.includes(result.kind) ? wideMap(ask(project, result).question as ReturnType<typeof questionOf<Wide>>) : null)
/** Whether it is a map of so much that someone should say so first, also when they just added it. */
export const isLarge = (project: Project, result: Result): boolean => !!manyHexagons(project, result) || wideOf(project, result) !== null
/** Jobs within reach of everyone, connections, maps of very many hexagons and those around a large network take long until it turns out that they do not. Anything else does once it did twice, since the first time also downloads. */
function isSlow(project: Project, result: Result): boolean {
  const own = took.get(result.id)
  const known = own?.about === aboutOf(result) ? own : null
  return (result.kind === 'times' && (result.inputs.measure === 'jobs' || (result.inputs.measure === 'between' && result.inputs.ids.some((id) => project.features[id]?.type === 'polygon')))) || (result.kind === 'flows' && hasTrips(result.inputs)) || manyHexagons(project, result) || typeof wideOf(project, result) === 'number' ? !known || known.last > WAIT_MS : !!known && Math.min(known.last, known.before) > WAIT_MS
}

/** Its answer is kept. One without an answer gets its first. */
export const isFrozen = ({ locked, output }: Pick<Result, 'locked' | 'output'>): boolean => !!locked && !!output

type Worked = 'adaArea' | 'paratransit' | 'microtransit' | 'commingling'
/** What the page works out from an answer, for those that do. Settings of an agency and rates are not part of the question. */
const estimated = (project: Project, result: ResultOf<Worked>) => (result.kind === 'adaArea' ? shiftEstimated(result, project) : result.kind === 'paratransit' ? estimateOf(result, project.study) : result.kind === 'microtransit' ? zonesEstimated(result, project) : sharingEstimated(result, project))
/** Whether that has changed since. */
const isOtherEstimate = (project: Project, result: Result): result is ResultOf<Worked> => (result.kind === 'adaArea' || result.kind === 'paratransit' || result.kind === 'microtransit' || result.kind === 'commingling') && JSON.stringify(estimated(project, result)) !== JSON.stringify(result.estimate)

/** In the background a tab finishes what it is doing and what someone told it to run. The rest waits until it shows again. */
const resting = () => typeof document !== 'undefined' && document.hidden

function update(): void {
  const project = store.get()
  if (project.id !== projectId) {
    projectId = project.id
    for (const map of [asked, given, told, took, kept]) map.clear()
    halt()
  }
  const all = Object.values(project.results)
  // One that is locked stays as it is, whatever changes around it.
  const free = all.filter((result) => !isFrozen(result))
  const misnamed = free.flatMap((result) => nameWithYear(project, result) ?? [])
  if (misnamed.length) {
    return store.derive((draft) => {
      for (const result of Object.values(draft.results)) if (!isFrozen(result)) result.name = nameWithYear(draft, result) ?? result.name
    })
  }
  // What the page works out from an answer is kept with it, since a map and a locked result go by it too.
  const other = free.flatMap((result) => (isOtherEstimate(project, result) ? [{ id: result.id, estimate: estimated(project, result) }] : []))
  if (other.length) {
    return store.derive((draft) => {
      for (const { id, estimate } of other) {
        const result = draft.results[id] as { estimate?: typeof estimate }
        if (estimate) result.estimate = estimate
        else delete result.estimate
      }
    })
  }
  for (const map of [asked, told, took]) for (const id of map.keys()) if (!project.results[id]) map.delete(id)
  const now = new Map(all.map((result) => [result.id, ask(project, result)]))
  for (const map of [given, told]) for (const [id, { hash }] of map) if (now.get(id)?.hash !== hash) map.delete(id)
  // With nothing chosen there is nothing to answer.
  const emptied = free.filter(({ id, output }) => output && !now.get(id)!.question).map(({ id }) => id)
  if (emptied.length) {
    return store.derive((draft) => {
      for (const id of emptied) Object.assign(draft.results[id]!, { output: null, inputsHash: '' })
    })
  }
  // Those answered before get that answer again.
  const known = free.flatMap((result) => { const { question, hash } = now.get(result.id)!; const output = question && hash !== result.inputsHash && kept.get(keptAs(result.kind, hash)); return output ? [{ id: result.id, asking: now.get(result.id)!, output }] : [] })
  if (known.length) {
    for (const { id } of known) dropShapes(id)
    return store.derive((draft) => { for (const { id, asking, output } of known) put(draft, id, asking, output) })
  }
  if (crashed) for (const { id } of free) if (crashed === workingOn(id, now.get(id)!.hash)) { told.set(id, { hash: now.get(id)!.hash, go: false }); crashed = null }
  const stale = free.filter(({ id, inputsHash }) => now.get(id)!.question && now.get(id)!.hash !== inputsHash).map(({ id }) => id)
  const waiting = stale.filter((id) => !given.has(id) && !(told.get(id)?.go ?? !isSlow(project, project.results[id]!)))
  publish(stale, waiting, all.filter((result) => isFrozen(result) && (now.get(result.id)!.hash !== result.inputsHash || isOtherEstimate(project, result))).map(({ id }) => id))

  // How large these are shows once the feeds are read. Until then nothing starts that may turn out to be very large.
  const unread = new Set(stale.filter((id) => !told.has(id) && wideOf(project, project.results[id]!) === 'unknown'))
  if (unread.size) for (const { source } of feedsIn(project)) void readFeed(source.fileId).catch(console.error)

  const { selected } = view.get()
  const wanted = stale.filter((id) => !given.has(id) && !unread.has(id) && !waiting.includes(id) && (selected.includes(id) || !resultHidden(project, project.results[id]!)))
  const mayStart = resting() ? wanted.filter((id) => told.get(id)?.go) : wanted
  const first = mayStart.find((id) => selected.includes(id)) ?? project.order.find((id) => mayStart.includes(id))
  clearTimeout(next)
  if (running) {
    const { id, kind, hash, since } = running
    if (wanted.includes(id) && now.get(id)!.hash === hash && (id === first || !selected.includes(first!))) return
    // Its answer is still worth a look while the question keeps changing, unless it takes long or another one matters more.
    const isOld = wanted.includes(id) && id === first && project.results[id]!.kind === kind
    const left = isOld ? since + SLOW_MS - performance.now() : 0
    if (left > 0) return void (next = setTimeout(update, left))
    halt()
  }
  if (first) void begin(first, now.get(first)!)
}
function publish(stale: readonly Id[], waiting: readonly Id[], kept: readonly Id[]): void {
  const before = results.get()
  const isOther = (ids: readonly Id[], was: ReadonlySet<Id>) => ids.length !== was.size || ids.some((id) => !was.has(id))
  const problems = Object.fromEntries([...given].map(([id, { problem }]) => [id, problem]))
  results.set({
    ...(isOther(stale, before.stale) && { stale: new Set(stale) }),
    ...(isOther(waiting, before.waiting) && { waiting: new Set(waiting) }),
    ...(isOther(kept, before.kept) && { kept: new Set(kept) }),
    ...(JSON.stringify(problems) !== JSON.stringify(before.problems) && { problems }),
    ...(before.working && !stale.includes(before.working) && { working: null }),
  })
}

function halt(): void {
  if (!running) return
  running.stop.abort()
  removeTabValue(WORKING)
  clearTimeout(running.late)
  running = null
  results.set({ working: null })
}
async function begin(id: Id, { result: asking, question, hash }: Asked): Promise<void> {
  const { kind } = store.get().results[id]!
  const own = running = {
    id, kind, hash, since: performance.now(), stop: new AbortController(),
    late: setTimeout(() => { results.set({ working: id }); writeTabValue(WORKING, workingOn(id, hash)) }, results.get().working === id ? 0 : QUICK_MS),
  }
  const answer = await run(kind, question as never, { signal: own.stop.signal }).catch((error: unknown) => {
    if (isOtherBuild(error)) return { problem: 'updated' as const }
    if (running === own) console.error(error)
    return { problem: 'crashed' as const, details: `${ANALYSES[kind].name}\n${BUILD}\n${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}\n${navigator.userAgent}` }
  })
  if (running !== own) return
  clearTimeout(own.late)
  removeTabValue(WORKING)
  running = null
  if ('problem' in answer) {
    given.set(id, { hash, ...answer })
    results.set({ working: null })
    return update()
  }
  const about = aboutOf(store.get().results[id]!)
  const last = took.get(id)
  took.set(id, { about, last: performance.now() - own.since, before: last?.about === about ? last.last : 0 })
  // Still going on in a drag: what shows it is being worked on stays.
  if (asked.get(id)?.hash === hash) results.set({ working: null })
  remember(kind, hash, answer.output as Answered)
  dropShapes(id)
  store.derive((draft) => put(draft, id, { result: asking, hash }, answer.output as Answered))
}
/** The shapes of a new answer may be others. */
function dropShapes(id: Id): void {
  const { selected, shapes, band } = view.get()
  if (selected[0] === id && shapes.length) view.set({ shapes: [] })
  if (band?.id === id) view.set({ band: null })
}
function put(draft: Project, id: Id, { result: asking, hash }: Pick<Asked, 'result' | 'hash'>, output: Answered): void {
  const result = draft.results[id]
  if (!result) return
  Object.assign(result, { output, inputsHash: hash })
  const said = saidOf(asking)
  if (said) result.said = said
  else delete result.said
}

/** Works one out: one that waits, or again after it failed or lacks some figures. */
export function runResult(id: Id): void {
  const result = store.get().results[id]
  if (result && isFrozen(result)) return
  const { hash } = asked.get(id) ?? {}
  if (hash === undefined) return
  told.set(id, { hash, go: true })
  if (result) kept.delete(keptAs(result.kind, hash))
  given.delete(id)
  if (store.get().results[id]?.inputsHash !== hash) return update()
  store.derive((draft) => { if (draft.results[id]) draft.results[id].inputsHash = '' })
}
export function stopResult(id: Id): void {
  if (running?.id !== id) return
  told.set(id, { hash: asked.get(id)!.hash, go: false })
  halt()
  update()
}
/** What is known about why one could not be worked out, for whoever can look into it. */
export const crashDetails = (id: Id): string => given.get(id)?.details ?? ''

/** What people set and then want again: distances and limits, but not what a result is about. */
const KEPT = ['near', 'whole', 'minutes', 'transit', 'time', 'closeFt', 'farFt', 'future', 'basis', 'miles', 'wasMiles', 'gapSqMi', 'breakMin', 'growth', 'year', 'keepsRiders', 'hours', 'waitMin', 'perHour', 'leastVehicles']
/** Of the last one like it, so that a quick answer is seldom to the wrong question. */
function lastUsed(project: Project, kind: AnalysisKind, begun: object): object {
  // Those of paratransit are the same in its views but commingling, which is about a zone. In any other analysis with several, each view has some of its own.
  const isLike = (one: AnalysisKind) => one === kind || ((kind === 'adaArea' || kind === 'paratransit') && one !== 'commingling' && isSameAnalysis(one, kind))
  const last = project.order.find((id) => project.results[id] && isLike(project.results[id].kind))
  if (!last) return {}
  const own = Object.fromEntries(Object.entries(project.results[last]!.inputs).filter(([name]) => KEPT.includes(name)))
  const { transit, ...others } = own as { transit?: ReachByTransit }
  const [was, now] = [project.results[last]!.inputs, begun] as Partial<RoutesChosen>[]
  // Transit routes are what it is about, unless it is about all of a network.
  const network = was!.routes === 'all' && now!.routes === 'all' && was!.network ? { network: was!.network } : {}
  return { ...others, ...network, ...(transit && hasRoutes(project) && { transit: { ...transit, routes: 'all' } }) }
}

/** What a new one starts with, before anyone changes it. */
export const usualInputs = <Inputs extends object>(kind: AnalysisKind, begun: Inputs): Inputs => ({ ...begun, ...lastUsed(store.get(), kind, begun) })
/** One map at a time: colors over colors mean nothing. */
function hideOthers(draft: Project, result: Result): void {
  if (isFilled(result)) for (const other of Object.values(draft.results)) if (isFilled(other)) other.hidden = true
}
/** Puts one back on the map in the place of another. A hidden study area hides its results too. */
export function showResult(draft: Project, id: Id): void {
  const result = draft.results[id]
  if (!result) return
  hideOthers(draft, result)
  delete result.hidden
  const area = parentArea(draft, result)
  if (area) delete draft.features[area]!.hidden
}
/** Shows the same as another kind of result, where an analysis has more than one: each has its own answer, and what is set stays. */
export function showAs<K extends AnalysisKind>(label: string, { id }: Pick<Result, 'id'>, kind: K, change: (result: ResultOf<K>, draft: Project) => void): void {
  const result = store.get().results[id]
  if (!result || isFrozen(result)) return
  const isOther = result.kind !== kind
  // Going back shows it at once.
  if (isOther && result.output && !results.get().stale.has(id)) remember(result.kind, result.inputsHash, result.output)
  store.edit(label, (draft) => {
    const own = draft.results[id] as Result & { estimate?: unknown }
    const isUsual = hasUsualName(draft, own)
    if (isOther) {
      Object.assign(own, { kind, output: null, inputsHash: '' })
      for (const name of ['estimate', 'said', 'look'] as const) delete own[name]
    }
    change(own as unknown as ResultOf<K>, draft)
    if (isUsual) own.name = newName(draft, own, id)
  })
  if (isOther) dropShapes(id)
}
/** Adds a result about what is selected. Null when there is nothing for it. `set` has the last word about its inputs. */
export type NewResult = Parameters<typeof addResult>
/** A new analysis as it would be, for saying how large it is before it is added. */
export function resultToBe(project: Project, [kind, selection = [], area, set]: NewResult): Result | null {
  const begun = ANALYSES[kind].start(area === undefined ? project : { ...project, study: { ...project.study, areaId: area } }, selection)
  if (!begun) return null
  const inputs = { ...begun.inputs, ...lastUsed(project, kind, begun.inputs) }
  set?.(inputs)
  return { ...begun, inputs, id: '', name: '', kind, inputsHash: '', output: null } as Result
}
export function addResult(kind: AnalysisKind, selection?: readonly string[], area?: Id | null, set?: (inputs: object) => void): Id | null {
  const { name, start } = ANALYSES[kind]
  const { selected, shapes } = view.get()
  const project = store.get()
  const source = area === undefined ? project : { ...project, study: { ...project.study, areaId: area } }
  const begun = start(source, selection ?? keysChosen(project, selected, shapes))
  if (!begun) return null
  const id = newId()
  store.edit(`Add ${name.toLowerCase()}`, (draft) => {
    const inputs = { ...begun.inputs, ...lastUsed(draft, kind, begun.inputs) }
    if (kind === 'ridership' || ('network' in inputs && inputs.network === 'compare')) (inputs as RoutesChosen).routes = withPairs(draft, [], (inputs as RoutesChosen).routes)
    set?.(inputs)
    const result = { ...begun, inputs, id, name: '', kind, inputsHash: '', output: null } as ResultOf<typeof kind>
    hideOthers(draft, result)
    draft.results[id] = { ...result, name: newName(draft, result, id) } as ResultOf<typeof kind>
    listFirst(draft, id)
  })
  return id
}

/** Follows the project and the selection from now on. */
export function followResults(): void {
  store.subscribe(update)
  view.subscribe(update)
  // How large a network is shows once its feeds are read.
  let { opened, failed } = feeds.get()
  feeds.subscribe(() => {
    const now = feeds.get()
    if (now.opened === opened && now.failed === failed) return
    ;({ opened, failed } = now)
    update()
  })
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => removeTabValue(WORKING))
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) update() })
  update()
}
