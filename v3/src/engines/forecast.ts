// Residents and jobs in a future year: which columns of a file say so, and where inside each zone the change goes.
import type { FeatureCollection } from 'geojson'
import type { FieldValue } from './files/shapes.ts'

type Kind = 'residents' | 'jobs'
export interface ForecastYear { year: number; residents?: string; jobs?: string }
export interface Forecast {
  /** The columns hold what is added since today, and not how many there are. */
  changes: boolean
  /** Without changes, the earliest is what the others are compared with. */
  years: ForecastYear[]
}

const RESIDENTS = /pop|resid|person|people/i
const JOBS = /emp|job/i
/** Densities and shares cannot be added up, and households are not people. */
const OTHER = /dens|per_|sq|acre|pct|percent|rate|share|unemp|^hh$|hh_?size|household(?!_?pop)/i
const CHANGE = /ch(an)?ge?|delta|diff|grow|added|adds?_|increase/i

function yearOf(column: string): number | null {
  const [, long] = /(?:^|\D)(20\d\d)(?:\D|$)/.exec(column) ?? []
  if (long) return Number(long)
  const [, short] = /(?:^|\D)(\d\d)(?:\D|$)/.exec(column) ?? []
  return short ? 2000 + Number(short) : null
}
/** A suggested mapping. Only explicit changes or totals with a base can be applied on import. */
export function forecastIn(columns: readonly string[], now: number, mode: 'suggest' | 'import' = 'suggest'): Forecast | null {
  const found = columns.flatMap((column) => {
    const year = yearOf(column)
    const kind: Kind | null = OTHER.test(column) ? null : RESIDENTS.test(column) ? 'residents' : JOBS.test(column) ? 'jobs' : null
    return year && kind ? [{ column, year, kind, isChange: CHANGE.test(column) }] : []
  })
  const pick = (isChange: boolean): ForecastYear[] => {
    const years = new Map<number, ForecastYear>()
    // The total before a part of it, such as that of households, and the shorter name before the longer.
    const rank = ({ column }: { column: string }) => (/tot/i.test(column) ? 0 : 100) + column.length
    for (const one of found.filter((each) => each.isChange === isChange).sort((a, b) => rank(a) - rank(b))) {
      const own = years.get(one.year) ?? { year: one.year }
      own[one.kind] ??= one.column
      years.set(one.year, own)
    }
    return [...years.values()].sort((a, b) => a.year - b.year)
  }
  const totals = pick(false)
  if (totals.length > 1 && totals[0]!.year <= now && totals.at(-1)!.year > now) return { changes: false, years: totals }
  const changes = pick(true).filter(({ year }) => year > now)
  if (changes.length) return { changes: true, years: changes }
  // A future total alone says nothing about growth. Leave the layer available for manual mapping.
  if (mode === 'import') return null
  const years = totals.filter(({ year }) => year > now)
  return years.length > 1 ? { changes: true, years } : null
}

const inOrder = (years: readonly ForecastYear[]) => [...years].sort((a, b) => a.year - b.year)
/** The years there is a change for. */
export function futureYears({ changes, years }: Forecast): ForecastYear[] {
  const [base, ...later] = inOrder(years)
  if (changes) return inOrder(years).filter(({ residents, jobs }) => residents || jobs)
  return later.filter(({ residents, jobs }) => (residents && base!.residents) || (jobs && base!.jobs))
}

export interface FutureColumns { from: Omit<ForecastYear, 'year'> | null; to: Omit<ForecastYear, 'year'> }
/** The columns for one of those years, and those they are compared with. */
export function columnsFor(forecast: Forecast, year: number): FutureColumns | null {
  const to = futureYears(forecast).find((one) => one.year === year)
  if (!to) return null
  const only = ({ residents, jobs }: ForecastYear) => ({ ...(residents && { residents }), ...(jobs && { jobs }) })
  return { from: forecast.changes ? null : only(inOrder(forecast.years)[0]!), to: only(to) }
}

const numberOf = (value: FieldValue | null | undefined): number | null => {
  const number = typeof value === 'string' ? Number(value.replaceAll(',', '').trim() || NaN) : typeof value === 'number' ? value : NaN
  return Number.isFinite(number) ? number : null
}
type Fields = Readonly<Record<string, FieldValue | null>>
type LayerChange = Record<Kind, number | null>

/** The layer summary keeps missing values distinct from zero. A missing value adds nothing to a block. */
export function changeIn(fields: Fields, columns: FutureColumns): Record<Kind, number>
export function changeIn(fields: Fields, columns: FutureColumns, missing: null): LayerChange
export function changeIn(fields: Fields, { from, to }: FutureColumns, missing: null | 0 = 0): LayerChange {
  const change = (kind: Kind) => {
    const [before, after] = [from ? from[kind] : null, to[kind]]
    if (!after || before === undefined) return missing
    const [a, b] = [before === null ? 0 : numberOf(fields[before]), numberOf(fields[after])]
    return a === null || b === null ? missing : b - a
  }
  return { residents: change('residents'), jobs: change('jobs') }
}

/** Sum the changes in the file before the analysis distributes them among census blocks. */
export function layerChanges(forecast: Forecast, { features }: FeatureCollection): (LayerChange & { year: number })[] {
  return futureYears(forecast).map(({ year }) => {
    const columns = columnsFor(forecast, year)!
    const total: LayerChange = { residents: null, jobs: null }
    for (const { geometry, properties } of features) {
      if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') continue
      if (!geometry.coordinates.length || !properties) continue
      const { residents, jobs } = changeIn(properties, columns, null)
      if (residents !== null) total.residents = (total.residents ?? 0) + residents
      if (jobs !== null) total.jobs = (total.jobs ?? 0) + jobs
    }
    return { year, ...total }
  })
}

export interface Growth {
  residents: number
  jobs: number
  /** What the zone should have lost and did not have. */
  heldResidents: number
  heldJobs: number
}
/** Shares the change of a zone among its blocks by who is there today, or evenly where nobody is. None goes below zero. */
export function spread(change: Record<Kind, number>, blocks: readonly Record<Kind, number>[]): Growth[] {
  const parts = (kind: Kind) => {
    const today = blocks.reduce((sum, one) => sum + one[kind], 0)
    const given = Math.max(change[kind], -today)
    return { share: (one: Record<Kind, number>) => (today ? one[kind] / today : 1 / blocks.length), given, held: given - change[kind] }
  }
  const [residents, jobs] = [parts('residents'), parts('jobs')]
  return blocks.map((one) => ({
    residents: residents.given * residents.share(one), jobs: jobs.given * jobs.share(one),
    heldResidents: residents.held * residents.share(one), heldJobs: jobs.held * jobs.share(one),
  }))
}
