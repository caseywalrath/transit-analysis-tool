// A transit route's schedule: periods of the day with one frequency each. Times are minutes after midnight and may pass
// 1440. Periods are kept in order and never overlap.

export type DayType = 'weekday' | 'saturday' | 'sunday'
/** Of each type, in a week. */
export const DAYS_A_WEEK: Record<DayType, number> = { weekday: 5, saturday: 1, sunday: 1 }
export const DAY_TYPES: readonly DayType[] = ['weekday', 'saturday', 'sunday']
/** A departure every `everyMin` minutes from `from` until before `to`. */
export interface Band {
  from: number
  to: number
  everyMin: number
}
export interface Schedule {
  weekday: Band[]
  saturday: Band[] | 'none'
  sunday: Band[] | 'saturday' | 'none'
}

/** The day a schedule covers: 3 a.m. until 3 a.m. */
export const DAY_START = 180
export const DAY_END = 1620
/** Period edges move in steps of this many minutes, which is also the shortest period. */
export const STEP = 15
const MOST = 240

/** Rounds up, forgiving the tiny errors of decimal arithmetic. */
export const roundUp = (value: number) => Math.ceil(value - 1e-9) || 0

export const bandsOn = (schedule: Schedule, day: DayType): Band[] => {
  const own = schedule[day]
  if (own === 'saturday') return bandsOn(schedule, 'saturday')
  return own === 'none' ? [] : own
}
export const tripsIn = ({ from, to, everyMin }: Band) => (everyMin > 0 && to > from ? roundUp((to - from) / everyMin) : 0)
export const tripsOn = (bands: readonly Band[]) => bands.reduce((sum, band) => sum + tripsIn(band), 0)
/** The most frequent period's minutes between departures, or null without departures. */
export const bestEvery = (bands: readonly Band[]) => {
  const every = bands.filter((band) => tripsIn(band) > 0).map(({ everyMin }) => everyMin)
  return every.length ? Math.min(...every) : null
}

// ---- Editing. Each returns new periods. ----

const snap = (minutes: number) => Math.round(minutes / STEP) * STEP
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const change = (bands: readonly Band[], index: number, next: Partial<Band>) => bands.map((band, i) => (i === index ? { ...band, ...next } : band))

/** Moves where a period starts or ends. A period that touches it there gives or takes the time. */
export function moveEdge(bands: readonly Band[], index: number, edge: 'from' | 'to', minutes: number): Band[] {
  const band = bands[index]
  if (!band) return [...bands]
  const beside = bands[edge === 'from' ? index - 1 : index + 1]
  const touches = beside && (edge === 'from' ? beside.to === band.from : beside.from === band.to)
  if (edge === 'from') {
    const low = !beside ? DAY_START : touches ? beside.from + STEP : beside.to
    const from = clamp(snap(minutes), low, band.to - STEP)
    const moved = change(bands, index, { from })
    return touches ? change(moved, index - 1, { to: from }) : moved
  }
  const high = !beside ? DAY_END : touches ? beside.to - STEP : beside.from
  const to = clamp(snap(minutes), band.from + STEP, high)
  const moved = change(bands, index, { to })
  return touches ? change(moved, index + 1, { from: to }) : moved
}
export const setEvery = (bands: readonly Band[], index: number, everyMin: number): Band[] => change(bands, index, { everyMin: clamp(everyMin, 1, MOST) })
export const removeBand = (bands: readonly Band[], index: number): Band[] => bands.filter((_, i) => i !== index)

/** Fills the free time around `at`, as frequent as the period next to it. Unchanged when that time is taken. */
export function addBand(bands: readonly Band[], at: number): Band[] {
  if (bands.some(({ from, to }) => at >= from && at < to)) return [...bands]
  const index = bands.filter(({ from }) => from <= at).length
  const [before, after] = [bands[index - 1], bands[index]]
  const from = before?.to ?? DAY_START
  const to = after?.from ?? DAY_END
  if (to - from < STEP) return [...bands]
  return bands.toSpliced(index, 0, { from, to, everyMin: (before ?? after)?.everyMin ?? 30 })
}
/** Cuts a period in two at `at`, or in the middle. */
export function splitBand(bands: readonly Band[], index: number, at?: number): Band[] {
  const band = bands[index]
  if (!band || band.to - band.from < 2 * STEP) return [...bands]
  const middle = clamp(snap(at ?? (band.from + band.to) / 2), band.from + STEP, band.to - STEP)
  return bands.toSpliced(index, 1, { ...band, to: middle }, { ...band, from: middle })
}
