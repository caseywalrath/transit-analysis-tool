// Which transit trip a commute has: the fewest transfers that get to work within a limit, or why there is none. docs/methods/commute-flows.md has the method.

/** What a commute without a trip is, in the order of its lists. Those with one follow, by how many times they transfer. */
export const NO_RIDE = ['walk', 'noHome', 'noWork', 'noEither', 'over'] as const
export const [WALK, NO_HOME, NO_WORK, NO_EITHER, OVER, ONE_SEAT] = [0, 1, 2, 3, 4, 5] as const
/** Whoever works this close walks, in minutes. A mile at 3 miles an hour. */
export const WALKED_MIN = 20

export interface Trip {
  /** Seconds to walk all the way. */
  foot: number
  /** Whether a stop is near home, and near work. */
  home: boolean
  work: boolean
  /** Seconds with up to one ride, two rides and so on. Not needed without both stops. */
  rides: readonly number[]
}
/** The place in the lists of a commute. `limit` is in seconds. */
export function groupOf({ foot, home, work, rides }: Trip, limit: number): number {
  if (foot <= WALKED_MIN * 60) return WALK
  if (!home || !work) return home ? NO_WORK : work ? NO_HOME : NO_EITHER
  const at = rides.findIndex((time) => time <= limit)
  return at < 0 ? OVER : ONE_SEAT + at
}

/** What another network does to a commute. */
export const CHANGES_OF_TRIP = ['gained', 'lost', 'toOneSeat', 'fromOneSeat'] as const
/** Its place in that list. Null where it has the same kind of trip. */
export function changeOfTrip(before: number, after: number): number | null {
  if (before === after) return null
  if (after < ONE_SEAT) return before < ONE_SEAT ? null : 1
  if (before < ONE_SEAT) return 0
  return after === ONE_SEAT ? 2 : before === ONE_SEAT ? 3 : null
}

const sum = (jobs: readonly number[]) => jobs.reduce((all, one) => all + one, 0)
/** Taken together: all jobs, those with a trip, and those without one that are too far to walk. */
export const togetherIn = (jobs: readonly number[]) => ({ all: sum(jobs), connected: sum(jobs.slice(ONE_SEAT)), gap: sum(jobs.slice(NO_HOME, ONE_SEAT)) })
