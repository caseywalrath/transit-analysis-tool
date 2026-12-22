import { DAY_TYPES } from '../../engines/schedule.ts'
import type { Band, Schedule } from '../../engines/schedule.ts'
import { MIXED } from '../controls/mixed.ts'
import type { Mixed } from '../controls/mixed.ts'

/** The schedules of several transit routes as one: each day is what they all have, or Mixed. */
export interface MixedSchedule {
  weekday: Band[] | Mixed
  saturday: Schedule['saturday'] | Mixed
  sunday: Schedule['sunday'] | Mixed
}

const NOTHING: Schedule = { weekday: [], saturday: 'none', sunday: 'none' }

const sameDay = (a: Schedule[keyof Schedule], b: Schedule[keyof Schedule]) => {
  if (typeof a === 'string' || typeof b === 'string') return a === b
  return a.length === b.length && a.every(({ from, to, everyMin }, i) => from === b[i]!.from && to === b[i]!.to && everyMin === b[i]!.everyMin)
}

export function mixSchedules(schedules: readonly Schedule[]): MixedSchedule {
  const [first = NOTHING, ...rest] = schedules
  const mixed: MixedSchedule = { ...first }
  for (const day of DAY_TYPES) if (rest.some((other) => !sameDay(first[day], other[day]))) mixed[day] = MIXED
  return mixed
}
