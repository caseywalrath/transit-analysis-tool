// The figures of microtransit zones, for the panel, the table and the printed page.
import type { ZoneFigures } from '../../engines/microtransit.ts'
import { DAY_TYPES, type DayType } from '../../engines/schedule.ts'
import { threeDigits, whole } from '../../format.ts'
import type { Microtransit } from '../../project/types.ts'

export const CASES = ['Low', 'Typical', 'High'] as const
export const ZONE_ROWS: { id: string; label: string; column: string; of: (one: ZoneFigures) => number | null; digits: number; text: (value: number) => string }[] = [
  { id: 'weekdayTrips', label: 'Weekday trips', column: 'Weekday trips', of: ({ weekdayTrips }) => weekdayTrips, digits: 0, text: threeDigits },
  { id: 'vehicles', label: 'Vehicles in service', column: 'Vehicles in service', of: ({ vehicles }) => vehicles, digits: 0, text: whole },
  { id: 'needed', label: 'Vehicles needed', column: 'Vehicles needed', of: ({ needed }) => needed, digits: 0, text: whole },
  { id: 'hours', label: 'Revenue hours per year', column: 'Revenue hours per year', of: ({ revenueHours }) => revenueHours, digits: 0, text: threeDigits },
  { id: 'cost', label: 'Cost per year', column: 'Cost per year ($)', of: ({ cost }) => cost, digits: 0, text: (value) => `$${threeDigits(value)}` },
  { id: 'perRevenueHour', label: 'Trips/rev hr', column: 'Trips/rev hr', of: ({ perRevenueHour }) => perRevenueHour, digits: 2, text: (value) => value.toFixed(2) },
  { id: 'perTrip', label: 'Cost per trip', column: 'Cost per trip ($)', of: ({ perTrip }) => perTrip, digits: 2, text: (value) => `$${value.toFixed(2)}` },
]
/** The type of day that the waits and the map are for. */
export const dayShown = ({ zones }: Microtransit): DayType => DAY_TYPES.find((day) => zones[0]?.cases[1]?.[day]) ?? 'weekday'
