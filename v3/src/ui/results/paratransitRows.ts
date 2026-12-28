// The figures of paratransit, for the panel and the table alike.
import type { ParatransitCase } from '../../engines/paratransit.ts'
import { figureOf } from '../../engines/profile.ts'
import { oneMile, short, threeDigits, whole } from '../../format.ts'
import { agencyOf } from '../../project/paratransit.ts'
import { vehiclesOf } from '../../paratransit.ts'
import type { AdaAreaResult, AdaGroup, AgencyParatransit, Paratransit, ParatransitArea, Study } from '../../project/types.ts'
import { showNumber } from '../controls/number.ts'

const money = (value: number) => `$${value.toFixed(2)}`
export const PARATRANSIT_ROWS: { id: string; label: string; column: string; of: (one: ParatransitCase) => number | null; digits: number; text: (value: number) => string }[] = [
  { id: 'trips', label: 'Trips', column: 'Trips per year', of: ({ trips }) => trips, digits: 0, text: threeDigits },
  { id: 'hours', label: 'Revenue hours', column: 'Revenue hours per year', of: ({ revenueHours }) => revenueHours, digits: 0, text: threeDigits },
  { id: 'cost', label: 'Cost', column: 'Cost per year ($)', of: ({ cost }) => cost, digits: 0, text: (value) => `$${threeDigits(value)}` },
  { id: 'perRevenueHour', label: 'Trips/rev hr', column: 'Trips/rev hr', of: ({ perRevenueHour }) => perRevenueHour, digits: 2, text: (value) => value.toFixed(2) },
  { id: 'vehicles', label: 'Peak vehicles', column: 'Peak vehicles', of: ({ vehicles }) => vehicles, digits: 0, text: whole },
  { id: 'perTrip', label: 'Cost per trip', column: 'Cost per trip ($)', of: ({ perTrip }) => perTrip, digits: 2, text: money },
]
/** Those of the residents of an area that are counted, in the order of an answer. */
export const ADA_GROUPS: AdaGroup[] = ['ambulatory', 'disability', 'over64']
/** What is in the area. */
export const AREA_ROWS: { label: string; of: (one: ParatransitArea) => number | null; digits: number; text: (value: number) => string }[] = [
  { label: 'Square miles', of: ({ sqMi }) => sqMi, digits: 1, text: oneMile },
  { label: 'Residents', of: ({ residents }) => residents.value, digits: 0, text: threeDigits },
  ...ADA_GROUPS.map((id, i) => ({ label: figureOf(id).label, of: ({ groups }: ParatransitArea) => groups[i] ?? null, digits: 0, text: threeDigits })),
  { label: 'Jobs', of: ({ jobs }) => jobs.value, digits: 0, text: threeDigits },
]
/** The columns beside that of today. */
export const casesNamed = (cases: readonly ParatransitCase[]): { name: string; one: ParatransitCase }[] => cases.map((one, i) => ({ name: cases.length === 1 ? 'Scenario' : ['Low', 'Typical', 'High'][i]!, one }))
/** Trips a year for each resident, in the area that they were counted in. */
export const perResident = ({ base: { residents } }: Paratransit, trips: number | null): number | null => (trips && residents.value ? trips / residents.value : null)


/** What the estimate starts from, with where it is from when the agency has not said it. */
export function agencySaid(study: Pick<Study, 'paratransit'>): { name: keyof AgencyParatransit; label: string; text: string }[] {
  const { trips, year, perRevenueHour, perHour, vehicles, miles } = agencyOf(study)
  const from = (name: keyof AgencyParatransit) => (study.paratransit?.[name] === undefined ? ', U.S. median' : '')
  return [
    { name: 'trips', label: 'Trips per year', text: trips === null ? 'None' : whole(trips) },
    { name: 'year', label: 'Year of trips', text: String(year) },
    { name: 'perRevenueHour', label: 'Trips/rev hr', text: `${showNumber(perRevenueHour)}${from('perRevenueHour')}` },
    { name: 'perHour', label: 'Rate per hour', text: `$${showNumber(perHour)}${from('perHour')}` },
    { name: 'vehicles', label: 'Peak vehicles', text: vehicles === null ? `${trips === null ? '' : `${whole(vehiclesOf(study))}, `}U.S. median` : whole(vehicles) },
    { name: 'miles', label: 'Distance in use', text: `${showNumber(miles)} mi` },
  ]
}

export interface ChangeRow { label: string; /** Gained, kept and lost. */ values: (number | null)[]; digits: number; text: (value: number) => string }
/** Trips of the year that they are estimated for, when that is another one than they were counted in. */
export const tripsLabel = ({ inputs: { growth, year } }: Pick<AdaAreaResult, 'inputs'>): string => (growth && year ? `Trips in ${year}` : 'Trips per year')
/** Who gains and who loses, in the area itself and in its trips. */
export function changeRows(result: Pick<AdaAreaResult, 'inputs' | 'output' | 'estimate'>): ChangeRow[] {
  const changed = result.output?.changed ?? []
  const row = (label: string, of: (one: (typeof changed)[number]) => number | null | undefined, digits = 0, text = short): ChangeRow => ({ label, values: changed.map((one) => of(one) ?? null), digits, text })
  return [
    row('Square miles', ({ sqMi }) => sqMi, 1, oneMile), row('Residents', ({ residents }) => residents.value),
    ...ADA_GROUPS.map((id, i) => row(figureOf(id).label, ({ groups }) => groups?.[i])), row('Jobs', ({ jobs }) => jobs.value),
    ...(result.estimate ? [{ label: tripsLabel(result), values: [...result.estimate.trips], digits: 0, text: threeDigits }] : []),
  ].filter(({ values }) => values.some((value) => value !== null))
}
