// The figures of microtransit zones, for the panel, the table and the printed page.
import type { ZoneFigures } from '../../engines/microtransit.ts'
import { threeDigits, whole } from '../../format.ts'

export const CASES = ['Low', 'Typical', 'High'] as const
export const ZONE_ROWS: { id: string; label: string; column: string; of: (one: ZoneFigures) => number | null; digits: number; text: (value: number) => string }[] = [
  { id: 'weekdayTrips', label: 'Weekday requests', column: 'Weekday requests', of: ({ daily, weekdayTrips }) => daily?.requests ?? weekdayTrips, digits: 0, text: whole },
  { id: 'vehicles', label: 'Vehicles in service', column: 'Vehicles in service', of: ({ daily, vehicles }) => daily ? daily.vehicles : vehicles, digits: 0, text: whole },
  { id: 'averageWait', label: 'Average wait', column: 'Average wait (min)', of: ({ daily, averageWait }) => daily ? daily.wait : averageWait ?? null, digits: 1, text: (value) => `${whole(value)} min` },
  { id: 'servedCount', label: 'Served', column: 'Served', of: ({ daily }) => daily?.served ?? null, digits: 0, text: whole },
  // Reconcile whole riders after combining zones. Financial ratios still use fractional counts.
  { id: 'unserved', label: 'Unserved', column: 'Unserved', of: ({ daily }) => daily?.served == null ? null : Math.round(daily.requests) - Math.round(daily.served), digits: 0, text: whole },
  { id: 'served', label: 'Trips served', column: 'Trips served (%)', of: ({ daily, served }) => served === undefined ? null : daily ? (daily.requests && daily.served !== null ? 100 * daily.served / daily.requests : null) : 100 * served, digits: 1, text: (value) => `${whole(value)}%` },
  { id: 'needed', label: 'Vehicles needed', column: 'Vehicles needed', of: ({ needed }) => needed, digits: 0, text: whole },
  { id: 'hours', label: 'Revenue hours per year', column: 'Revenue hours per year', of: ({ revenueHours }) => revenueHours, digits: 0, text: threeDigits },
  { id: 'cost', label: 'Cost per year', column: 'Cost per year ($)', of: ({ cost }) => cost, digits: 0, text: (value) => `$${threeDigits(value)}` },
  { id: 'perRevenueHour', label: 'Trips/rev hr', column: 'Trips/rev hr', of: ({ perRevenueHour }) => perRevenueHour, digits: 2, text: (value) => value.toFixed(2) },
  { id: 'perTrip', label: 'Cost per trip', column: 'Cost per trip ($)', of: ({ perTrip }) => perTrip, digits: 2, text: (value) => `$${value.toFixed(2)}` },
  { id: 'shared', label: 'Shared trips', column: 'Shared trips (%)', of: ({ shared }) => (shared === undefined ? null : 100 * shared), digits: 1, text: (value) => `${whole(value)}%` },
]
