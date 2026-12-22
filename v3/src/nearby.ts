// What is around the selected site: the area, the streets walked, residents and jobs. Worked out again whenever anything it
// depends on changes, and shared by the map and the details. Not saved.
import type { Counts, WalkInput } from './data/near.ts'
import { circle } from './engines/areas.ts'
import type { Walked } from './engines/streets.ts'
import { milesOf, nearOf } from './project/near.ts'
import type { Id, LngLat, Project, Study } from './project/types.ts'
import { store } from './session.ts'
import { createStore, view } from './view.ts'
import { run } from './worker/run.ts'

export interface Nearby {
  /** The site these are about. */
  id: Id | null
  /** Null while it is being worked out, or cannot be. */
  parts: LngLat[][][] | null
  streets: readonly Walked[]
  counts: Counts | null
  /** `failed`: streets could not be downloaded, so there is no area. `far`: no street is close, so it is a straight line. */
  problem: 'failed' | 'far' | null
  isWaiting: boolean
}
const NOTHING: Nearby = { id: null, parts: null, streets: [], counts: null, problem: null, isWaiting: false }
export const nearby = createStore<Nearby>(NOTHING)

interface Question { id: Id; at: LngLat; miles: number; walk: WalkInput | null; census: Study['census'] }
/** How long an answer to the last question may stay while the next is worked out, so that nothing blinks during a drag. */
const STALE_MS = 300
/** A question still running after this long gives way to a newer one. Before, it finishes, so a drag shows figures along the way. */
const SLOW_MS = 150

let current: { key: string; question: Question } | null = null
/** The question that the area on show answers. */
let shownKey = ''
/** The question being worked on. */
let running: { key: string; since: number; stop: AbortController } | null = null
let expiry: ReturnType<typeof setTimeout> | undefined
let next: ReturnType<typeof setTimeout> | undefined

function questionOf(project: Project): Question | null {
  const { selected } = view.get()
  const site = selected.length === 1 ? project.features[selected[0]!] : undefined
  if (site?.type !== 'point' || site.role !== 'site') return null
  const { walking, census } = project.study
  const rule = nearOf(project, site.id)
  const miles = milesOf(rule, walking.speedMph)
  const perSec = walking.speedMph / 3600
  return {
    id: site.id, at: site.at, miles, census,
    walk: rule.along === 'straight' ? null : {
      places: [site.at], miles,
      // A distance is only a distance. Waiting to cross counts when walking is timed.
      delays: rule.minutes === undefined ? { major: 0, minor: 0 } : { major: walking.majorCrossingSec * perSec, minor: walking.minorCrossingSec * perSec },
      closed: walking.closedStreets,
      links: Object.values(project.features).flatMap((feature) => (feature.type === 'line' && feature.walkLink ? [{ id: feature.id, path: feature.path }] : [])),
    },
  }
}

function update(): void {
  const question = questionOf(store.get())
  const key = question ? JSON.stringify([store.get().id, question]) : ''
  if (key === (current?.key ?? '')) return
  current = question && { key, question }
  if (!question) {
    stop()
    nearby.set(NOTHING)
    shownKey = ''
    return
  }
  if (nearby.get().id !== question.id) {
    nearby.set({ ...NOTHING, id: question.id })
    shownKey = ''
  }
  // This needs no working out, so it keeps up with the pointer.
  if (!question.walk) {
    nearby.set({ parts: straight(question), streets: [], problem: null })
    shownKey = key
  }
  expiry ??= setTimeout(expire, STALE_MS)
  clearTimeout(next)
  if (running) next = setTimeout(begin, Math.max(0, running.since + SLOW_MS - performance.now()))
  else begin()
}

function stop(): void {
  running?.stop.abort()
  running = null
  clearTimeout(next)
  clearTimeout(expiry)
  expiry = undefined
}
/** The last answer is too old to go on showing. An area that is already the new one stays while its figures are awaited. */
function expire(): void {
  expiry = undefined
  nearby.set({ counts: null, isWaiting: true, ...(current?.question.walk && current.key !== shownKey && { parts: null, streets: [], problem: null }) })
}

type Area = Pick<Nearby, 'parts' | 'streets' | 'problem'>
const straight = ({ at, miles }: Question): LngLat[][][] => [[circle(at, miles)]]
async function areaOf(question: Question, signal: AbortSignal): Promise<Area> {
  if (!question.walk) return { parts: straight(question), streets: [], problem: null }
  const found = await run('findWalkArea', question.walk, { signal })
  if (!found) return { parts: null, streets: [], problem: 'failed' }
  return found.missed.length ? { parts: straight(question), streets: [], problem: 'far' } : { parts: found.parts, streets: found.streets, problem: null }
}
const FAILED: Counts = { residents: { value: null, problem: 'failed' }, jobs: { value: null, problem: 'failed' } }

function begin(): void {
  clearTimeout(next)
  running?.stop.abort()
  if (!current) return
  const { key, question } = current
  const own = running = { key, since: performance.now(), stop: new AbortController() }
  const { signal } = own.stop
  const isWanted = () => running === own && current !== null
  /** Skips the area when a newer straight line is already on the map. */
  const show = (answer: Area) => {
    if (current!.key !== key && !current!.question.walk) return
    nearby.set(answer)
    shownKey = key
  }
  const work = async () => {
    const area = await areaOf(question, signal)
    if (!isWanted()) return
    show(area)
    return area.parts && run('countIn', { parts: area.parts, census: question.census }, { signal })
  }
  void work().catch((error: unknown) => {
    if (!isWanted()) return null
    // Not a failed download, which comes back as an answer.
    console.error(error)
    if (question.walk) nearby.set({ parts: null, streets: [], problem: 'failed' })
    return question.walk ? null : FAILED
  }).then((counts) => {
    if (!isWanted()) return
    running = null
    clearTimeout(expiry)
    expiry = undefined
    if (current!.key === key) return nearby.set({ counts: counts ?? null, isWaiting: false })
    nearby.set({ counts: counts ?? null })
    expiry = setTimeout(expire, STALE_MS)
    begin()
  })
}

/** Asks again, after something could not be downloaded. */
export function retryNearby(): void {
  if (current) current.key = ''
  shownKey = ''
  update()
}

/** Follows the project and the selection from now on. */
export function followNearby(): void {
  store.subscribe(update)
  view.subscribe(update)
  update()
}
