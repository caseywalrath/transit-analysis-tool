// The figures of a zone with and without ADA trips, for the panel, the table and the printed page.
import { threeDigits, whole } from '../../format.ts'
import type { ComminglingEstimate, ComminglingSide } from '../../project/types.ts'

const money = (value: number) => `$${threeDigits(value)}`
export const SHARING_ROWS: { id: keyof ComminglingSide; label: string; column: string; text: (value: number) => string }[] = [
  { id: 'vehicles', label: 'Vehicles in service', column: 'Vehicles in service', text: whole },
  { id: 'needed', label: 'Vehicles needed', column: 'Vehicles needed', text: whole },
  { id: 'zoneHours', label: 'Zone hours', column: 'Zone revenue hours per year', text: threeDigits },
  { id: 'zoneCost', label: 'Zone cost', column: 'Zone cost per year ($)', text: money },
  { id: 'adaHours', label: 'Paratransit hours', column: 'Paratransit revenue hours per year', text: threeDigits },
  { id: 'adaCost', label: 'Paratransit cost', column: 'Paratransit cost per year ($)', text: money },
  { id: 'total', label: 'Total cost', column: 'Total cost per year ($)', text: money },
]
/** The middle share of hours saved. */
export const middleOf = ({ cases }: ComminglingEstimate) => cases[1]!
/** A share of the paratransit hours, or that none is enough. */
export const breakEvenText = (share: number | null): string | null => (share === null ? null : share > 1 ? 'Never' : `${whole(100 * share)}% of hours saved`)
