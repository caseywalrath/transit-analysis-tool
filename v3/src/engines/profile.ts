// Who is in an area: counts, densities and shares from the American Community Survey's tables, and how they color a map.
// Only counts are scaled where a census area is partly inside. Shares come from the scaled counts, and a census area's own
// shares and densities are always those of all of it.
import type { Estimate } from './people.ts'

/** The value and margin of error of each cell in turn. Null where there is none. */
export type SurveyRow = readonly (number | null)[]
/** How much of each census area counts: for its residents, and for its households. */
export interface Inside { residents: ReadonlyMap<string, number>; homes: ReadonlyMap<string, number> }
/** Tables that count households or homes: families, income, tenure and vehicles, internet, and languages at home. */
const OF_HOMES = /^(B11|B19|B25|B28|C16)/
export interface Survey { cells: readonly string[]; rows: ReadonlyMap<string, SurveyRow> }

export type Unit = 'count' | 'density' | 'percent' | 'dollars' | 'sqMi'
export interface FigureKind {
  id: string
  label: string
  /** None for those that lead. */
  theme?: string
  unit: Unit
}
/** `part` out of `whole`, each a sum of cells. */
interface Share { part: readonly string[]; whole: readonly string[]; /** Published for tracts only. */ tracts?: true }

const cells = (table: string, ...numbers: number[]) => numbers.map((number) => `${table}_${String(number).padStart(3, '0')}`)
const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

const RESIDENTS = 'B01003_001'
const HOUSEHOLDS = 'B11001_001'
const INCOME = 'B19013_001'
/** Households by income, from the least. */
const INCOMES = cells('B19001', ...run(2, 17))
const INCOME_FROM = [0, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 100, 125, 150, 200].map((thousands) => thousands * 1000)
/** The survey does not say how far above this the highest incomes are. */
export const TOP_INCOME = 200_000

const shares: (FigureKind & Share)[] = ([
  ['poverty', 'In poverty', 'Income', cells('C17002', 2, 3), cells('C17002', 1)],
  ['twicePoverty', 'Under twice poverty', 'Income', cells('C17002', ...run(2, 7)), cells('C17002', 1)],
  ['noVehicle', 'No vehicle', 'Vehicles', cells('B25044', 3, 10), cells('B25044', 1)],
  ['oneVehicle', 'One vehicle', 'Vehicles', cells('B25044', 4, 11), cells('B25044', 1)],
  ['under18', 'Under 18', 'Age', cells('B01001', ...run(3, 6), ...run(27, 30)), cells('B01001', 1)],
  ['young', '18 to 24', 'Age', cells('B01001', ...run(7, 10), ...run(31, 34)), cells('B01001', 1)],
  ['over64', '65 and over', 'Age', cells('B01001', ...run(20, 25), ...run(44, 49)), cells('B01001', 1)],
  ['minority', 'Minority', 'Race and ethnicity', cells('B03002', ...run(4, 9), 12), cells('B03002', 1)],
  ['hispanic', 'Hispanic or Latino', 'Race and ethnicity', cells('B03002', 12), cells('B03002', 1)],
  ['black', 'Black', 'Race and ethnicity', cells('B03002', 4), cells('B03002', 1)],
  ['asian', 'Asian', 'Race and ethnicity', cells('B03002', 6), cells('B03002', 1)],
  ['limitedEnglish', 'Limited English', 'Language and disability', cells('C16002', 4, 7, 10, 13), cells('C16002', 1)],
  ['disability', 'With a disability', 'Language and disability', cells('B18101', ...[4, 7, 10, 13, 16, 19, 23, 26, 29, 32, 35, 38]), cells('B18101', 1), true],
  // Of those 5 and older.
  ['ambulatory', 'Difficulty walking', 'Language and disability', cells('B18105', ...[4, 7, 10, 13, 16, 20, 23, 26, 29, 32]), cells('B18105', 1), true],
  ['singleParent', 'Single parents', 'Households', cells('B11003', 10, 16), cells('B11001', 1)],
  ['noInternet', 'No internet at home', 'Households', cells('B28002', 13), cells('B28002', 1)],
  ['renters', 'Renters', 'Housing', cells('B25003', 3), cells('B25003', 1)],
  ['rentBurden', 'Rent over 30% of income', 'Housing', cells('B25070', ...run(7, 10)), cells('B25070', ...run(2, 10))],
  ['apartments', 'In buildings of 5 or more', 'Housing', cells('B25024', ...run(6, 9)), cells('B25024', 1)],
  ['droveAlone', 'Drove alone', 'Commuting', cells('B08301', 3), cells('B08301', 1)],
  ['carpool', 'Carpool', 'Commuting', cells('B08301', 4), cells('B08301', 1)],
  ['transit', 'Transit', 'Commuting', cells('B08301', 10), cells('B08301', 1)],
  ['bike', 'Bike', 'Commuting', cells('B08301', 18), cells('B08301', 1)],
  ['walk', 'Walk', 'Commuting', cells('B08301', 19), cells('B08301', 1)],
  ['home', 'From home', 'Commuting', cells('B08301', 21), cells('B08301', 1)],
  ['early', 'Leave before 6 AM', 'Commuting', cells('B08302', 2, 3, 4), cells('B08302', 1)],
  ['far', 'Commute 45 min or more', 'Commuting', cells('B08303', 11, 12, 13), cells('B08303', 1)],
] satisfies [string, string, string, string[], string[], true?][]).map(([id, label, theme, part, whole, tracts]) => ({ id, label, theme, unit: 'percent', part, whole, ...(tracts && { tracts }) }))

/** Every figure, in the order they are shown. */
export const FIGURES: readonly FigureKind[] = [
  { id: 'residents', label: 'Residents', unit: 'count' },
  { id: 'jobs', label: 'Jobs', unit: 'count' },
  { id: 'households', label: 'Households', unit: 'count' },
  { id: 'sqMi', label: 'Area', unit: 'sqMi' },
  { id: 'residentDensity', label: 'Residents per sq mi', unit: 'density' },
  { id: 'jobDensity', label: 'Jobs per sq mi', unit: 'density' },
  { id: 'income', label: 'Median household income', theme: 'Income', unit: 'dollars' },
  ...shares.map(({ id, label, theme, unit }): FigureKind => ({ id, label, theme, unit })),
  { id: 'lowWage', label: 'Low-wage jobs', theme: 'Jobs', unit: 'percent' },
  { id: 'daily', label: 'Jobs in retail, health, education', theme: 'Jobs', unit: 'percent' },
]
export function canMapCount(output: { total: Profile; areas: readonly { values: Record<string, number | null> }[] }, id: string) {
  return output.total[id + 'Count']?.value != null && output.areas.some(area => area.values[id + 'Count'] != null)
}
export const PROFILE_COUNTS = FIGURES.filter(figure => figure.unit === 'percent').map(figure => ({
  ...figure, id: figure.id + 'Count', label: figure.label + ' (number)', unit: 'count' as const,
}))
/** Whether a figure of this name is known only for census tracts. */
export const isTractOnly = (label: string): boolean => TRACT_ONLY.has(label.replace(/ \((number|%)\)$/, ''))
const TRACT_ONLY = new Set(shares.flatMap(({ label, tracts }) => (tracts ? [label] : [])))
export const figureOf = (id: string): FigureKind => PROFILE_COUNTS.find(one => one.id === id) ?? FIGURES.find((one) => one.id === id) ?? FIGURES[0]!
/** The three headline totals use density so that large census areas do not dominate the map. */
export const SHADED_BY: Readonly<Record<string, string>> = { residents: 'residentDensity', jobs: 'jobDensity', households: 'householdDensity' }

/** What the survey has to be asked for, by census area and always by tract. */
export const CELLS: readonly string[] = [...new Set([RESIDENTS, HOUSEHOLDS, INCOME, ...INCOMES, ...shares.filter(({ tracts }) => !tracts).flatMap(({ part, whole }) => [...whole, ...part])])]
export const TRACT_CELLS: readonly string[] = [...new Set(shares.filter(({ tracts }) => tracts).flatMap(({ part, whole }) => [...whole, ...part]))]

export interface Amount { value: number | null; margin?: number }
export type Profile = Record<string, Amount>

export interface Surveys { areas: Survey; tracts: Survey }
/** Finds cells of a survey by name. */
const reader = ({ cells: known, rows }: Survey) => {
  const place = new Map(known.map((cell, i) => [cell, i * 2]))
  return (geoid: string, cell: string): Estimate | null => {
    const row = rows.get(geoid)
    const at = place.get(cell)
    const value = row && at !== undefined ? row[at] : null
    return typeof value === 'number' ? { value, margin: row![at! + 1] ?? null } : null
  }
}
type Read = ReturnType<typeof reader>
/** What the survey has to be asked for to read some of the shares, and how to: from 0 to 1, or null. */
export const shareCells = (ids: readonly string[]): string[] => [...new Set(shares.filter(({ id }) => ids.includes(id)).flatMap(({ part, whole }) => [...whole, ...part]))]
/** The cells of those a share is about. */
export const shareParts = (id: string): readonly string[] => shares.find((share) => share.id === id)!.part
export function shareReader(survey: Survey): (geoid: string, id: string) => number | null {
  const read = reader(survey)
  const byId = new Map(shares.map((share) => [share.id, share]))
  const sum = (geoid: string, wanted: readonly string[]) => wanted.reduce((all, cell) => all + (read(geoid, cell)?.value ?? 0), 0)
  return (geoid, id) => {
    const { part, whole } = byId.get(id)!
    const all = sum(geoid, whole)
    return all > 0 ? sum(geoid, part) / all : null
  }
}
/** How many are in some groups, from the share of each census area inside. Null where the survey has no figure. */
export function groupsInside(inside: Inside, survey: Survey, ids: readonly string[]): (number | null)[] {
  const read = reader(survey)
  return ids.map((id) => sumOf(inside, read, shares.find((share) => share.id === id)!.part)?.value ?? null)
}
/** The cells to ask the survey for to count such groups, by census area and by tract. */
export const groupCells = (ids: readonly string[]): { areas: string[]; tracts: string[] } => {
  const byTract = new Set(shares.filter(({ tracts }) => tracts).map(({ id }) => id))
  return { areas: [RESIDENTS, ...shareCells(ids.filter((id) => !byTract.has(id)))], tracts: shareCells(ids.filter((id) => byTract.has(id))) }
}
/** The same with those that are known only for tracts, by the rate of the tract, as an area profile has them. */
export function groupsByRate(inside: Inside, { areas, tracts }: Surveys, ids: readonly string[]): (number | null)[] {
  const [read, readTract] = [reader(areas), reader(tracts)]
  return ids.map((id) => {
    const share = shares.find((one) => one.id === id)!
    return (share.tracts ? byRate(inside, read, readTract, share) : sumOf(inside, read, share.part))?.value ?? null
  })
}
const tractOf = (geoid: string) => geoid.slice(0, 11)

/** The sum of some cells over census areas by the share of each that counts, with its margin of error as in people.ts. Null when there is nothing to add. */
function sumOf(shares: Inside, read: Read, wanted: readonly string[]): Estimate | null {
  // Cells added up are of one table.
  const inside = OF_HOMES.test(wanted[0]!) ? shares.homes : shares.residents
  let [sum, squares, ofNobody, found, exact] = [0, 0, 0, false, true]
  for (const [geoid, share] of inside) {
    for (const cell of wanted) {
      const one = read(geoid, cell)
      if (!one) continue
      found = true
      sum += one.value * share
      if (one.margin === null) { exact = false; continue }
      const square = (one.margin * share) ** 2
      if (one.value) squares += square
      else ofNobody = Math.max(ofNobody, square)
    }
  }
  return found ? { value: sum, margin: exact ? Math.sqrt(squares + ofNobody) : null } : null
}
/** One count out of another, as a percentage. */
function percentOf(part: Estimate | null, whole: Estimate | null): Amount {
  if (!part || !whole || !(whole.value > 0)) return { value: null }
  const share = part.value / whole.value
  if (part.margin === null || whole.margin === null) return { value: share * 100 }
  const rest = part.margin ** 2 - (share * whole.margin) ** 2
  // As the Census Bureau does where the difference is below zero.
  return { value: share * 100, margin: Math.sqrt(rest >= 0 ? rest : part.margin ** 2 + (share * whole.margin) ** 2) / whole.value * 100 }
}
/** The income that a share of the households is below, from 0 to 1, with those within each band of income spread evenly. */
function incomeAt(share: number, bands: readonly number[]): number | null {
  const wanted = bands.reduce((sum, one) => sum + one, 0) * share
  if (!wanted) return null
  let below = 0
  for (const [i, band] of bands.entries()) {
    const from = INCOME_FROM[i]!
    const to = INCOME_FROM[i + 1]
    if (below + band >= wanted) return to === undefined ? TOP_INCOME : from + ((wanted - below) / band) * (to - from)
    below += band
  }
  return TOP_INCOME
}
/** The middle of the households. */
const middleIncome = (inside: Inside, read: Read): number | null => incomeAt(1 / 2, INCOMES.map((cell) => sumOf(inside, read, [cell])?.value ?? 0))
/** Half of the range of incomes that the middle of the households can be in: the margin of error of the share below it, read off the bands
    of income, as the Census Bureau does for a median. Undefined where that range has no known end. */
function incomeMargin(inside: Inside, read: Read): number | undefined {
  const bands = INCOMES.map((cell) => sumOf(inside, read, [cell]) ?? { value: 0, margin: 0 })
  const values = bands.map(({ value }) => value)
  const whole = values.reduce((sum, one) => sum + one, 0)
  if (!whole || bands.some(({ margin }) => margin === null)) return undefined
  const marginOf = (some: typeof bands, part = 1) => Math.hypot(...some.map(({ margin }, i) => margin! * (i === some.length - 1 ? part : 1)))
  let [at, below] = [0, 0]
  while (at < values.length - 1 && below + values[at]! < whole / 2) below += values[at++]!
  const { margin } = percentOf({ value: whole / 2, margin: marginOf(bands.slice(0, at + 1), values[at] ? (whole / 2 - below) / values[at]! : 0) }, { value: whole, margin: marginOf(bands) })
  const [low, high] = [1 / 2 - margin! / 100, 1 / 2 + margin! / 100].map((share) => (share >= 1 ? TOP_INCOME : incomeAt(Math.max(1e-9, share), values)!))
  return high! >= TOP_INCOME ? undefined : (high! - low!) / 2
}
/** A rate known only for tracts, given to a census area's own residents. */
const byRate = ({ residents: inside }: Inside, residents: Read, tracts: Read, { part, whole }: Share): Estimate | null => {
  let [sum, found] = [0, false]
  for (const [geoid, share] of inside) {
    const all = new Map([[tractOf(geoid), 1]])
    const tract = { residents: all, homes: all }
    const rate = percentOf(sumOf(tract, tracts, part), sumOf(tract, tracts, whole)).value
    const lived = residents(geoid, RESIDENTS)
    if (rate === null || !lived) continue
    found = true
    sum += (rate / 100) * lived.value * share
  }
  return found ? { value: sum, margin: null } : null
}

/** The margin of error of such a sum. The residents of each tract share its rate, so its margin of error is that of all of them. Null where one is missing. */
function rateMargin({ residents: inside }: Inside, residents: Read, tracts: Read, { part, whole }: Share): number | null {
  const lived = new Map<string, number>()
  for (const [geoid, share] of inside) lived.set(tractOf(geoid), (lived.get(tractOf(geoid)) ?? 0) + (residents(geoid, RESIDENTS)?.value ?? 0) * share)
  let squares = 0
  for (const [geoid, some] of lived) {
    const all = new Map([[geoid, 1]])
    const tract = { residents: all, homes: all }
    const { value, margin } = percentOf(sumOf(tract, tracts, part), sumOf(tract, tracts, whole))
    if (value === null || !some) continue
    if (margin === undefined) return null
    squares += ((margin / 100) * some) ** 2
  }
  return Math.sqrt(squares)
}

/** Jobs in an area, and how many of them pay little or are in retail, health care or education. */
export interface Work { jobs: number | null; lowWage?: number | null; daily?: number | null }
/** What an area holds, from the share of each census area inside it. */
export function profileOf(inside: Inside, { areas, tracts }: Surveys, { jobs, lowWage = null, daily = null }: Work, sqMi: number): Profile {
  const [read, readTract] = [reader(areas), reader(tracts)]
  const amountOf = (sum: Estimate | null): Amount => (sum ? { value: sum.value, ...(sum.margin !== null && { margin: sum.margin }) } : { value: null })
  const perSqMi = ({ value, margin }: Amount): Amount => (value === null || !(sqMi > 0) ? { value: null } : { value: value / sqMi, ...(margin !== undefined && { margin: margin / sqMi }) })
  const residents = sumOf(inside, read, [RESIDENTS])
  const ofJobs = (some: number | null): Amount => ({ value: some === null || !jobs ? null : (some / jobs) * 100 })
  return {
    residents: amountOf(residents),
    jobs: { value: jobs },
    households: amountOf(sumOf(inside, read, [HOUSEHOLDS])),
    sqMi: { value: sqMi },
    residentDensity: perSqMi(amountOf(residents)),
    jobDensity: perSqMi({ value: jobs }),
    income: { value: middleIncome(inside, read) },
    ...Object.fromEntries(shares.map((share) => [share.id, share.tracts ? percentOf(byRate(inside, read, readTract, share), residents && { ...residents, margin: null }) : percentOf(sumOf(inside, read, share.part), sumOf(inside, read, share.whole))])),
    ...Object.fromEntries(shares.map(share => [share.id + 'Count', amountOf(share.tracts ? byRate(inside, read, readTract, share) : sumOf(inside, read, share.part))])),
    lowWageCount: { value: lowWage }, dailyCount: { value: daily },
    lowWage: ofJobs(lowWage),
    daily: ofJobs(daily),
  }
}

/** The same with margins of error that a profile goes without, so that two periods can be compared: of figures known only for tracts, and of the middle
    income. A middle income that is above what the survey says has no value here, since it cannot be told how far. */
export function comparable(profile: Profile, inside: Inside, { areas, tracts }: Surveys): Profile {
  const [read, readTract] = [reader(areas), reader(tracts)]
  const [income, everyone] = [profile.income!.value, profile.residents!.value]
  const found: Profile = { ...profile, income: { value: income === TOP_INCOME ? null : income } }
  const margin = found.income!.value === null ? undefined : incomeMargin(inside, read)
  if (margin !== undefined) found.income!.margin = margin
  for (const share of shares) {
    if (!share.tracts || profile[share.id]!.value === null || !everyone) continue
    const own = rateMargin(inside, read, readTract, share)
    if (own === null) continue
    found[share.id] = { ...profile[share.id]!, margin: (own / everyone) * 100 }
    found[`${share.id}Count`] = { ...profile[`${share.id}Count`]!, margin: own }
  }
  return found
}
/** Tables that began later than the others, by the last year of the first survey with them. */
const SINCE: Readonly<Record<string, number>> = { C16002: 2016, B28002: 2017 }
export const isAsked = (cell: string, year: number): boolean => year >= (SINCE[cell.split('_')[0]!] ?? 0)

/** What colors a census area on the map: always figures of all of it, however little of it is inside. */
export function shadesOf(geoid: string, { areas, tracts }: Surveys, jobs: Work | undefined, sqMi: number): Record<string, number | null> {
  const whole = new Map([[geoid, 1]])
  const profile = profileOf({ residents: whole, homes: whole }, { areas, tracts }, jobs ?? { jobs: null }, sqMi)
  const { value: households } = profile.households!
  const read = reader(areas)
  return {
    residentDensity: profile.residentDensity!.value,
    jobDensity: profile.jobDensity!.value,
    householdDensity: households === null || !(sqMi > 0) ? null : households / sqMi,
    income: read(geoid, INCOME)?.value ?? null,
    ...Object.fromEntries(PROFILE_COUNTS.map(({ id }) => [id, profile[id]!.value])),
    ...Object.fromEntries([...shares.map(({ id }) => id), 'lowWage', 'daily'].map((id) => [id, profile[id]!.value])),
  }
}
