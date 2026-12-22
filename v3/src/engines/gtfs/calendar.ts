// Dates and which services run on them.
import { pad2 } from './csv.ts'
import { isDate } from './feed.ts'
import type { DateRange, Feed } from './feed.ts'

export type DayType = 'weekday' | 'saturday' | 'sunday'
export const DAY_TYPES: readonly DayType[] = ['weekday', 'saturday', 'sunday']

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const

const parts = (date: string) => [Number(date.substring(0, 4)), Number(date.substring(4, 6)) - 1, Number(date.substring(6, 8))] as const

const weekdayIndex = (date: string) => new Date(Date.UTC(...parts(date))).getUTCDay()

export const addDays = (date: string, n: number) => {
  const [y, m, day] = parts(date)
  const d = new Date(Date.UTC(y, m, day + n))
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`
}

/** A real calendar date in YYYYMMDD form. The round trip matters: Date.UTC would quietly roll 20261340 over. */
export const isRealDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !isDate(s)) return false
  const [y, m, d] = parts(s)
  const t = new Date(Date.UTC(y, m, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m && t.getUTCDate() === d
}

/** Whole days since the epoch; differences of two of these are exact day counts. */
export const utcDay = (date: string) => Date.UTC(...parts(date)) / 86400000

/** First and last date the calendar files mention, null when they mention none. */
export const dateRange = (feed: Feed): DateRange | null => {
  if (feed.range !== undefined) return feed.range
  const dates = [...feed.calendar.flatMap(({ start, end }) => [start, end]), ...feed.calendarDates.keys()].sort()
  feed.range = dates.length === 0 ? null : { start: dates[0]!, end: dates.at(-1)! }
  return feed.range
}

// Services the weekly calendar alone runs on that date.
const calendarRun = (feed: Feed, date: string) => {
  const wd = weekdayIndex(date)
  return new Set(feed.calendar.filter((c) => date >= c.start && date <= c.end && c.days[wd]).map((c) => c.id))
}

/** Sorted ids of the services running on the date, exceptions applied. */
export const activeServices = (feed: Feed, date: string): string[] => {
  let list = feed.activeCache.get(date)
  if (!list) {
    const set = isDate(date) ? calendarRun(feed, date) : new Set<string>()
    const x = feed.calendarDates.get(date)
    for (const id of x?.add ?? []) set.add(id)
    for (const id of x?.rem ?? []) set.delete(id)
    list = [...set].sort()
    feed.activeCache.set(date, list)
  }
  return [...list]
}

export const dayType = (feed: Feed, date: string) => {
  const wd = weekdayIndex(date)
  const x = feed.calendarDates.get(date)
  let exception = false
  if (x) {
    const run = calendarRun(feed, date)
    exception = x.add.length > 0 || x.rem.some((id) => run.has(id))
  }
  const type: DayType = wd === 0 ? 'sunday' : wd === 6 ? 'saturday' : 'weekday'
  return { date, weekday: WEEKDAYS[wd]!, dayType: type, exception }
}
