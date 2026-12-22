// What is around the selected points: the area, the streets walked, residents and jobs. Worked out again whenever anything it
// depends on changes, and shared by the map and the details. Not saved.
import type { AreaInput, Counts } from './data/near.ts'
import type { StreetSource } from './data/streetMap.ts'
import { circle } from './engines/areas.ts'
import type { Walked } from './engines/streets.ts'
import { milesOf, nearOf } from './project/near.ts'
import type { Id, LngLat, Project, Study } from './project/types.ts'
import { store } from './session.ts'
import { createStore, view } from './view.ts'
import { run } from './worker/run.ts'

export interface Nearby {
  /** The points these are about. */
  ids: readonly Id[]
  /** Null while it is being worked out, or cannot be. */
  parts: LngLat[][][] | null
  streets: readonly Walked[]
  /** Who published them. Null while the area follows no streets. */
  streetsFrom: StreetSource | null
  counts: Counts | null
  /** `failed`: streets could not be downloaded, so there is no area. `far`: a point has no street close by, so it is measured in a straight line. */
  problem: 'failed' | 'far' | null
  isWaiting: boolean
}
export const NOTHING: Nearby = { ids: [], parts: null, streets: [], streetsFrom: null, counts: null, problem: null, isWaiting: false }
export const nearby = createStore<Nearby>(NOTHING)

/** More points than this at once would mean downloading a whole region. */
export const MOST_TOGETHER = 100

/** `circle` alone is quick enough to work out here. */
interface Question { ids: readonly Id[]; circle: { at: LngLat; miles: number } | null; area: AreaInput; census: Study['census'] }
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
  const points = selected.flatMap((id) => { const one = project.features[id]; return one?.type === 'point' ? [one] : [] })
  if (!points.length || points.length < selected.length || points.length > MOST_TOGETHER) return null
  const { walking, census } = project.study
  const perSec = walking.speedMph / 3600
  const area: AreaInput = { straight: [], walks: [], closed: [], links: [] }
  const walks = new Map<string, AreaInput['walks'][number]>()
  for (const { id, at } of points) {
    const rule = nearOf(project, id)
    const miles = milesOf(rule, walking.speedMph)
    if (rule.along === 'straight') {
      area.straight.push({ at, miles })
      continue
    }
    const together = walks.get(JSON.stringify(rule))
    if (together) together.places.push(at)
    // A distance is only a distance. Waiting to cross counts when walking is timed.
    else walks.set(JSON.stringify(rule), { places: [at], miles, delays: rule.minutes === undefined ? { major: 0, minor: 0 } : { major: walking.majorCrossingSec * perSec, minor: walking.minorCrossingSec * perSec } })
  }
  if (walks.size) {
    area.walks = [...walks.values()]
    area.closed = walking.closedStreets
    area.links = Object.values(project.features).flatMap((feature) => (feature.type === 'line' && feature.walkLink ? [{ id: feature.id, path: feature.path }] : []))
  }
  return { ids: selected, circle: points.length === 1 ? area.straight[0] ?? null : null, area, census }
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
  if (nearby.get().ids.join() !== question.ids.join()) {
    nearby.set({ ...NOTHING, ids: question.ids })
    shownKey = ''
  }
  // This needs no working out, so it keeps up with the pointer.
  if (question.circle) {
    nearby.set(straight(question.circle))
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
  nearby.set({ counts: null, isWaiting: true, ...(current && !current.question.circle && current.key !== shownKey && NO_AREA) })
}

type Area = Pick<Nearby, 'parts' | 'streets' | 'streetsFrom' | 'problem'>
const NO_AREA: Area = { parts: null, streets: [], streetsFrom: null, problem: null }
const NO_STREETS: Area = { ...NO_AREA, problem: 'failed' }
const straight = ({ at, miles }: { at: LngLat; miles: number }): Area => ({ ...NO_AREA, parts: [[circle(at, miles)]] })
async function areaOf(question: Question, signal: AbortSignal): Promise<Area> {
  if (question.circle) return straight(question.circle)
  const found = await run('findArea', question.area, { signal })
  if (!found) return NO_STREETS
  const { isFar, ...area } = found
  return { ...area, problem: isFar ? 'far' : null }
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
    if (current!.key !== key && current!.question.circle) return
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
    if (!question.circle) nearby.set(NO_STREETS)
    return question.circle ? FAILED : null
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
