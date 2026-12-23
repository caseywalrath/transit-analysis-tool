// Lengths, areas and money as the interface writes them.
import { FT_PER_MI } from './engines/paths.ts'
import { TOP_INCOME, type Unit } from './engines/profile.ts'

const ACRES_PER_SQ_MI = 640
const fixed = (value: number, digits: number) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const miles = (value: number): string => (value < 0.2 ? `${fixed(value * FT_PER_MI, 0)} ft` : `${fixed(value, value < 10 ? 2 : 1)} mi`)
export const squareMiles = (value: number): string => (value < 0.1 ? `${fixed(value * ACRES_PER_SQ_MI, 1)} acres` : `${fixed(value, value < 10 ? 2 : 1)} sq mi`)
/** To three meaningful digits: more would claim a precision no plan has. */
export const dollars = (value: number): string => `$${Number(value.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
export const whole = (value: number): string => fixed(value, 0)
export const percent = (value: number): string => `${fixed(value, 1)}%`
/** A figure of an area profile. */
export const amount = (unit: Unit, value: number): string =>
  (unit === 'percent' ? percent(value) : unit === 'dollars' ? `${dollars(value)}${value >= TOP_INCOME ? '+' : ''}` : unit === 'sqMi' ? squareMiles(value) : whole(value))
