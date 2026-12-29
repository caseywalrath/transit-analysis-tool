// Boardings from a table, given to the transit routes and stops they are of.
import type { Table } from './files/csv.ts'
import { DAY_TYPES, type DayType } from './schedule.ts'

type Counted = Partial<Record<DayType, number>>
/** What one row counts, by whatever the row calls its transit route and stop. */
export interface CountRow { route: string[]; stop: string[]; riders: Counted }

const wordsOf = (text: string) => text.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(' ').replace(/\bweek (?=days?\b)/g, 'week').replace(/\bfiscal year\b/g, 'fy').split(' ').filter(Boolean)
const DAYS: Record<DayType, RegExp> = { weekday: /^(weekdays?|wkda?y|wd|mon fri|m f)$/, saturday: /^sat(urdays?)?$/, sunday: /^sun(days?)?$/ }
const dayIn = (words: readonly string[]) => DAY_TYPES.find((day) => words.some((word, i) => DAYS[day].test(word) || DAYS[day].test(`${word} ${words[i + 1]}`)))
const isCount = (words: readonly string[]) => words.some((word) => /^(board(ings?|ed)?|ons?|rider(s|ship)?|passengers?)$/.test(word))
/** Of the same days, but not boardings. */
const isOther = (words: readonly string[]) => words.some((word) => /^(alight(ings?|ed)?|offs?|loads?|trips?|hours?|miles?|per|percent|pct|productivity|rank|change|cost|headways?|frequency|frequencies|every|span|speed|vehicles?|buses)$/.test(word))
/** Nothing but the day, so that it can only be the count. */
const isOnlyDay = (words: readonly string[]) => words.every((word) => /^(week|wk)?da?ys?$|^(wkdy|wd|mon|fri|m|f|sat|saturday|saturdays|sun|sunday|sundays|avg|ave|average|mean|daily|total|counts?|\d+)$/.test(word))
/** The ways to name a thing, those that tell the most apart first. */
const NAMES = {
  route: [/^(transit )?(route|line|rte|rt)( (no|num|number|code|short name|short))?$/, /^(route|line) id$/, /^(route|line) (long )?(name|desc|description)$/],
  stop: [/^(bus |transit )?(stop|station)( (no|num|number|code))?$/, /^(stop|station) id$/, /^(stop|station) name$/],
}

/** `rows` names those that are there more than once. */
export interface CountProblem { problem: 'countPeriod' | 'duplicateCounts'; rows?: string[] }
const PERIOD: CountProblem = { problem: 'countPeriod' }
export const countsIn = (table: Table): CountRow[] | null => {
  const result = readCounts(table)
  return Array.isArray(result) ? result : null
}

/** A year in a daily count's label is fine. A whole year's boardings cannot stand in for a weekday. */
const longerPeriod = (words: readonly string[]) => (words.some((word) => /^(annual(ly)?|monthly|yearly|weekly|quarterly|years?|quarters?|months?|weeks?|ytd)$/.test(word))
  // A fiscal year only says when, beside a type of day or an average.
  || (words.some((word) => /^fy(\d{2}|\d{4})?$/.test(word)) && !dayIn(words) && !words.some((word) => /^(avg|ave|average|mean|daily)$/.test(word))))
  && !words.some((word) => /^(avg|ave|average|mean|daily)$/.test(word) && (word === 'daily' || dayIn(words)))

/** An unsafe count file can still be used for its map features. */
export function readCounts({ columns, rows }: Table): CountRow[] | CountProblem | null {
  const heads = columns.map(wordsOf)
  const named = (kind: keyof typeof NAMES) => NAMES[kind].flatMap((pattern) => heads.flatMap((words, i) => (pattern.test(words.join(' ')) ? [i] : [])))
  const [routes, stops] = [named('route'), named('stop')]
  if (!routes.length && !stops.length) return null
  const potential = heads.flatMap((words, i) => (isOther(words) || routes.includes(i) || stops.includes(i) ? [] : [{ i, words, day: dayIn(words) }]))
  const usable = potential.filter(({ words }) => !longerPeriod(words))
  const byDay = DAY_TYPES.flatMap((day) => {
    const own = usable.filter((one) => one.day === day)
    const best = own.find(({ words }) => isCount(words)) ?? own.find(({ words }) => isOnlyDay(words))
    return best ? [{ day, i: best.i }] : []
  })
  const single = usable.find(({ words, day }) => !day && isCount(words))
  // A row for each type of day instead of a column.
  const dayAt = byDay.length ? -1 : heads.findIndex((_, i) => rows.some((row) => dayIn(wordsOf(row[i]!))) && rows.every((row) => wordsOf(row[i]!).length < 4) && !routes.includes(i) && !stops.includes(i))
  if (!byDay.length && !single) return potential.some(({ words }) => isCount(words) && longerPeriod(words)) ? PERIOD : null
  if (heads.some((words, i) => !isCount(words) && words.some((word) => /^(week|month|date|year|quarter|fy)$/.test(word)) && new Set(rows.map((row) => row[i]!.trim())).size > 1)) return PERIOD

  if (heads.some((words, i) => /^(period|units?|count type|time period|day type)$/.test(words.join(' ')) && rows.some((row) => longerPeriod(wordsOf(row[i]!))))) return PERIOD

  const seen = new Set<string>()
  const repeated = new Set<string>()
  const found = rows.flatMap((row): CountRow[] => {
    const text = (at: number[]) => at.map((i) => row[i]!.trim()).filter(Boolean)
    const riders: Counted = {}
    const count = (day: DayType | undefined, i: number) => {
      const value = row[i]!.trim().replaceAll(',', '')
      if (day && value && Number.isFinite(Number(value)) && Number(value) >= 0) riders[day] = Number(value)
    }
    if (byDay.length) for (const { day, i } of byDay) count(day, i)
    else count(dayAt < 0 ? 'weekday' : dayIn(wordsOf(row[dayAt]!)), single!.i)
    const [route, stop] = [text(routes), text(stops)]
    if (!Object.keys(riders).length || (!route.length && !stop.length)) return []
    // Compare the entire row so that equal counts in two directions remain separate.
    const key = JSON.stringify(row.map((cell) => cell.trim()))
    // Without riders, a row can be there again and change nothing.
    if (seen.has(key) && Object.values(riders).some((count) => count > 0)) repeated.add([route[0], stop[0]].filter(Boolean).join(' '))
    seen.add(key)
    return [{ route, stop, riders }]
  })
  if (repeated.size) return { problem: 'duplicateCounts', rows: [...repeated] }
  return found.length ? found : null
}

/** A transit route or stop that can have a count, by its names, those that tell the most apart first. */
export interface Countable { key: string; kind: 'route' | 'stop'; names: readonly string[] }

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^(route|line|stop) (?=.)/, '').replace(/^0+(?=\d)/, '').replace(/^(\d+)\.0+$/, '$1')

/** By name. Null for one that several have. */
function indexOf(things: readonly Countable[], kind: Countable['kind']): Map<string, string | null> {
  const index = new Map<string, string | null>()
  const own = things.filter((thing) => thing.kind === kind)
  for (let level = 0; own.some(({ names }) => names.length > level); level++) {
    const now = new Map<string, string | null>()
    for (const { key, names } of own) {
      const name = plain(names[level] ?? '')
      if (name && !index.has(name)) now.set(name, now.has(name) ? null : key)
    }
    for (const [name, key] of now) index.set(name, key)
  }
  return index
}

/**
 * The riders of each thing the rows name, added up, and the names nothing has. `drawn` things and those of one feed can both
 * have the same count, since a copy is counted instead of what it was copied from. Of several feeds, the one that has more of
 * the names comes first.
 */
export function matchCounts(rows: readonly CountRow[], drawn: readonly Countable[], feeds: readonly (readonly Countable[])[]): { riders: Map<string, Counted>; missed: string[] } {
  const riders = new Map<string, Counted>()
  const missed = new Set<string>()
  for (const kind of ['route', 'stop'] as const) {
    const named = rows.filter((row) => row[kind].length)
    const keyIn = (index: Map<string, string | null>, names: readonly string[]) => names.map((name) => index.get(plain(name))).find((key) => key)
    const inDrawn = indexOf(drawn, kind)
    const inFeeds = feeds.map((things) => indexOf(things, kind))
      .map((index) => ({ index, has: new Set(named.flatMap((row) => keyIn(index, row[kind]) ?? [])).size }))
      .sort((a, b) => b.has - a.has).map(({ index }) => index)
    for (const row of named) {
      let inFeed: string | undefined
      for (const index of inFeeds) inFeed ??= keyIn(index, row[kind]) ?? undefined
      const keys = [keyIn(inDrawn, row[kind]), inFeed].filter((key) => key !== null && key !== undefined)
      if (!keys.length) missed.add(row[kind][0]!)
      for (const key of keys) {
        const sum = riders.get(key) ?? {}
        for (const day of DAY_TYPES) if (row.riders[day] !== undefined) sum[day] = (sum[day] ?? 0) + row.riders[day]
        riders.set(key, sum)
      }
    }
  }
  for (const sum of riders.values()) for (const day of DAY_TYPES) if (sum[day] !== undefined) sum[day] = Math.round(sum[day] * 10) / 10
  return { riders, missed: [...missed] }
}
