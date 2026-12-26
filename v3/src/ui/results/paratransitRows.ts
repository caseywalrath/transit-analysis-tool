// The figures of paratransit, for the panel and the table alike.
import type { ParatransitCase } from '../../engines/paratransit.ts'
import { threeDigits, whole } from '../../format.ts'
import { agencyOf } from '../../project/paratransit.ts'
import { vehiclesOf } from '../../paratransit.ts'
import type { AgencyParatransit, Paratransit, Study } from '../../project/types.ts'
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
