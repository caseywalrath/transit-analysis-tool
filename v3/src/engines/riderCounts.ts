// Boardings from a table, given to the transit routes and stops they are of.
import type { Table } from './files/csv.ts'
import { DAY_TYPES, type DayType } from './schedule.ts'

type Counted = Partial<Record<DayType, number>>
/** What one row counts, by whatever the row calls its transit route and stop. */
export interface CountRow {
  route: string[]
  stop: string[]
  riders: Counted
  /** In column order. Null stands for an explicit total across that part. */
  parts?: (string | null)[]
}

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

// Only a heading for a service part can turn a label like "All" into a subtotal.
const PART = /^(?:(?:route|service) )?(?:dir|direction|branch|pattern|trip|time|time of day|time period|period|day part|daypart|hour|departure|departure time|start time)(?: id| code| number| name| no)?$/
const isTotal = (text: string) => /^(total|all|both|combined)$/i.test(text.trim())

/** `rows` names those that are there more than once. */
export interface CountProblem { problem: 'countPeriod' | 'duplicateCounts' | 'overlappingCounts'; rows?: string[] }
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

/** Additional columns stay with the rows only until the import is settled. */
interface CountField {
  label: string
  kind: 'agency' | 'period' | 'season' | 'other'
  values: string[]
}
export interface CountTable { rows: CountRow[]; fields: CountField[] }

const periodField = (words: string[]) => !isCount(words) && words.some((word) => /^(week|month|date|year|quarter|fy)$/.test(word))

/** A reader without a planner to choose a reporting period must still refuse mixed periods. */
export function readCounts(table: Table): CountRow[] | CountProblem | null {
  const result = countTable(table)
  if (!result || 'problem' in result) return result
  if (result.fields.some(({ kind }) => kind === 'period')) return PERIOD
  const review = reviewCounts(result, [])
  return review.problem ?? (review.questions.length ? null : review.rows)
}

/** An unsafe count file can still be used for its map features. */
export function countTable({ columns, rows }: Table): CountTable | CountProblem | null {
  const heads = columns.map(wordsOf)
  const named = (kind: keyof typeof NAMES) => NAMES[kind].flatMap((pattern) => heads.flatMap((words, i) => (pattern.test(words.join(' ')) ? [i] : [])))
  const [routes, stops] = [named('route'), named('stop')]
  if (!routes.length && !stops.length) return null
  // A footer can also have an empty year or repeat on every page of a report.
  if (routes.length) rows = rows.filter((row) => !routes.some((i) => /^total$/i.test(row[i]!.trim())))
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

  if (heads.some((words, i) => /^(period|units?|count type|time period|day type)$/.test(words.join(' ')) && rows.some((row) => longerPeriod(wordsOf(row[i]!))))) return PERIOD

  const parts = heads.flatMap((words, i) => i !== dayAt && PART.test(words.join(' ')) ? [i] : [])
  const labels = heads.flatMap((words, i) => {
    if (i === dayAt || routes.includes(i) || stops.includes(i) || parts.includes(i) || isCount(words) || isOther(words) || dayIn(words)) return []
    const name = words.join(' ')
    if (/^(lat|latitude|lon|long|lng|longitude|x|y|wkt|geometry|units?|count type|day type|row|id|index|notes?|comments?|column \d+)$/.test(name)) return []
    const kind: CountField['kind'] = /^(?:(?:transit|operating) )?(agency|operator|provider)( (name|id|code))?$/.test(name) ? 'agency'
      : periodField(words) ? 'period' : words.includes('season') ? 'season' : 'other'
    return [{ i, label: columns[i]!, kind, values: [] as string[] }]
  })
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
    const counted: CountRow = { route, stop: route.length && stop.length && isTotal(stop[0]!) ? [] : stop, riders }
    if (parts.length) counted.parts = parts.map((i) => isTotal(row[i]!) ? null : row[i]!.trim().toLowerCase())
    for (const field of labels) field.values.push(row[field.i]!.trim())
    return [counted]
  })
  if (!found.length) return null
  const fields = labels.filter(({ kind, values }) => kind === 'agency' || new Set(values).size > 1)
  // When choices are possible, check repeats only in the selected reporting group.
  if (!fields.length && repeated.size) return { problem: 'duplicateCounts', rows: [...repeated] }
  return { rows: found, fields }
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

/** A subtotal covers rows with the same remaining parts, e.g. Both for AM leaves PM alone.
 * Compare the columns each kind of subtotal uses, not every pair of trips in a large file. */
function withoutDetail(rows: CountRow[], other: Map<CountRow, string>, day: DayType): CountRow[] | null {
  if (!rows.some((row) => row.parts?.includes(null))) return rows
  const key = (row: CountRow, at: number[]) => JSON.stringify([other.get(row), ...at.map((i) => row.parts?.[i])])
  const totals = new Map<string, { at: number[]; rows: CountRow[] }>()
  let detail: CountRow[] = []
  for (const row of rows) {
    if (!row.parts?.includes(null)) {
      detail.push(row)
      continue
    }
    const at = row.parts.flatMap((part, i) => part ? [i] : [])
    const mask = at.join(',')
    if (!totals.has(mask)) totals.set(mask, { at, rows: [] })
    totals.get(mask)!.rows.push(row)
  }
  // Remove rows covered by the broadest totals first. Never sum two partial totals
  // that cross, like North all day and both directions in the morning.
  const groups = [...totals.values()].sort((a, b) => a.at.length - b.at.length)
  const used: CountRow[] = []
  for (const [i, group] of groups.entries()) {
    const seen = new Map<string, number>()
    for (const row of group.rows) {
      const name = key(row, group.at)
      const value = row.riders[day]!
      if (seen.has(name) && (value || seen.get(name))) return null
      seen.set(name, value)
      used.push(row)
    }
    for (const next of groups.slice(i + 1)) {
      const common = group.at.filter((at) => next.at.includes(at))
      if (common.length === group.at.length) {
        next.rows = next.rows.filter((row) => !seen.has(key(row, common)))
      } else {
        const covered = new Set(group.rows.map((row) => key(row, common)))
        if (next.rows.some((row) => covered.has(key(row, common)))) return null
      }
    }
    detail = detail.filter((row) => !seen.has(key(row, group.at)))
  }
  return used.concat(detail)
}

/** A route-wide count can be present for just one day. Never discard the stop's own count. */
function countsOf(rows: CountRow[], kind: Countable['kind'], other: Map<CountRow, string>): Counted | null {
  const sum: Counted = {}
  for (const day of DAY_TYPES) {
    const counted = rows.filter((row) => row.riders[day] !== undefined)
    if (!counted.length) continue
    const direct = kind === 'route' ? counted.filter((row) => !row.stop.length) : []
    const used = withoutDetail(direct.length ? direct : counted, other, day)
    if (!used) return null
    sum[day] = Math.round(used.reduce((total, row) => total + row.riders[day]!, 0) * 10) / 10
  }
  return sum
}

/**
 * The riders of each thing the rows name, added up, and the names nothing has. `drawn` things and those of one feed can both
 * have the same count, since a copy is counted instead of what it was copied from. Of several feeds, the one that has more of
 * the names comes first.
 */
function identify(rows: readonly CountRow[], drawn: readonly Countable[], feeds: readonly (readonly Countable[])[]) {
  const groups = new Map<string, { kind: Countable['kind']; rows: CountRow[] }>()
  // The same stop may serve several routes, and the same route may be called by number or id.
  const identity = { route: new Map<CountRow, string>(), stop: new Map<CountRow, string>() }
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
      identity[kind].set(row, keys.at(-1) ?? `unmatched:${plain(row[kind][0]!)}`)
      for (const key of keys) {
        if (!groups.has(key)) groups.set(key, { kind, rows: [] })
        groups.get(key)!.rows.push(row)
      }
    }
  }
  return { groups, identity, missed }
}

export const agencyName = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()
export interface CountQuestion { label: string; options: string[]; value?: string }
export interface CountReview {
  questions: CountQuestion[]
  rows: CountRow[]
  agency?: string
  /** Names in the file that belong to the project's feeds when the chosen one does not. Their feeds are not what the rows are of. */
  otherAgencies?: string[]
  problem?: CountProblem
}

/** A route and its stops, distinct directions, or different days never compete for a count. */
function conflicts(rows: CountRow[], indexes: number[], identity: ReturnType<typeof identify>['identity']): number[][] {
  const groups = new Map<string, number[]>()
  const nonzero = new Set<string>()
  for (const i of indexes) {
    const row = rows[i]!
    for (const day of DAY_TYPES) {
      if (row.riders[day] === undefined) continue
      const key = JSON.stringify([identity.route.get(row), identity.stop.get(row), row.parts, day])
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(i)
      if (row.riders[day]) nonzero.add(key)
    }
  }
  return [...nonzero].map((key) => groups.get(key)!).filter((group) => group.length > 1)
}

/** Recompute the remaining questions after each choice. Only a complete answer supplies rows. */
export function reviewCounts({ rows, fields }: CountTable, agencies: readonly string[], answers: ReadonlyMap<string, string> = new Map(),
  drawn: readonly Countable[] = [], feeds: readonly (readonly Countable[])[] = []): CountReview {
  const { identity } = identify(rows, drawn, feeds)
  let indexes = rows.map((_, i) => i)
  let repeats = conflicts(rows, indexes, identity)
  const review: CountReview = { questions: [], rows: [] }
  const known = new Set(agencies.map(agencyName))
  // A file may give both an agency code and a name. Resolve the name first.
  const priority = (field: CountField) => field.kind === 'agency' && field.values.some((value) => known.has(agencyName(value))) ? -1
    : ['agency', 'period', 'season', 'other'].indexOf(field.kind)
  const distinguishes = (field: CountField, group: number[]) => new Set(group.map((i) => field.values[i])).size
  for (const field of fields.toSorted((a, b) => priority(a) - priority(b))) {
    const { kind, values, label } = field
    const options = [...new Set(indexes.map((i) => values[i]!))]
    const matches = kind === 'agency' ? options.filter((value) => value && known.has(agencyName(value))) : []
    if (options.length === 1) {
      if (matches.length) review.agency = matches[0]
      continue
    }
    // Don't treat an arbitrary measure or an ambiguous pair of extra columns as a reporting group.
    const needed = kind === 'period' || repeats.some((group) => kind === 'other'
      ? distinguishes(field, group) === group.length && fields.every((other) => other === field || other.kind !== 'other' || distinguishes(other, group) !== group.length)
      : distinguishes(field, group) > 1)
    // Another agency can have different route numbers which also exist in this project. With several agencies in the project,
    // the names that match none may be another way to write one of them ("UTA"), so their rows are not left out without asking.
    const auto = matches.length === 1 && known.size === 1
    if (!auto && !needed && matches.length !== 1) continue
    const choice = auto ? matches[0] : answers.get(label)
    const value = choice !== undefined && options.includes(choice) ? choice : undefined
    if (!auto) review.questions.push({ label, options, value })
    if (value === undefined) continue
    if (matches.includes(value)) review.agency = value
    else if (matches.length) review.otherAgencies = matches
    indexes = indexes.filter((i) => values[i] === value)
    repeats = conflicts(rows, indexes, identity)
  }
  if (review.questions.some(({ value }) => value === undefined)) return review
  if (repeats.length) {
    const names = repeats.map(([i]) => {
      const { route, stop } = rows[i!]!
      return [route[0], stop[0]].filter(Boolean).join(' ')
    })
    review.problem = { problem: 'duplicateCounts', rows: [...new Set(names)] }
  } else review.rows = indexes.map((i) => rows[i]!)
  return review
}

export function matchCounts(rows: readonly CountRow[], drawn: readonly Countable[], feeds: readonly (readonly Countable[])[]): { riders: Map<string, Counted>; missed: string[]; problem?: CountProblem } {
  const { groups, identity, missed } = identify(rows, drawn, feeds)
  const riders = new Map<string, Counted>()
  const overlaps = new Set<string>()
  for (const [key, group] of groups) {
    const counts = countsOf(group.rows, group.kind, identity[group.kind === 'route' ? 'stop' : 'route'])
    if (counts) riders.set(key, counts)
    else {
      const label = group.kind === 'route' ? 'Route' : 'Stop'
      const name = group.rows[0]![group.kind][0]!
      overlaps.add(name.toLowerCase().startsWith(label.toLowerCase() + ' ') ? name : `${label} ${name}`)
    }
  }
  if (overlaps.size) return { riders: new Map(), missed: [], problem: { problem: 'overlappingCounts', rows: [...overlaps] } }
  return { riders, missed: [...missed] }
}
