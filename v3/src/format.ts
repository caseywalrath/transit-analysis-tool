// Lengths, areas and money as the interface writes them.
import { FT_PER_MI } from './engines/paths.ts'
import type { DayType } from './engines/schedule.ts'
import { TOP_INCOME, type Unit } from './engines/profile.ts'

const ACRES_PER_SQ_MI = 640
const fixed = (value: number, digits: number) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const miles = (value: number): string => (value < 0.2 ? `${fixed(value * FT_PER_MI, 0)} ft` : `${fixed(value, value < 10 ? 2 : 1)} mi`)
/** In the unit that someone chose to measure in, however short or long. */
export const measured = (value: number, unit: 'miles' | 'feet'): string => (unit === 'feet' ? feet(value * FT_PER_MI) : `${fixed(value, value < 0.1 ? 3 : value < 10 ? 2 : 1)} mi`)
export const feet = (value: number): string => `${fixed(value, 0)} ft`
export const squareMiles = (value: number): string => (value < 0.1 ? `${fixed(value * ACRES_PER_SQ_MI, 1)} acres` : `${fixed(value, value < 10 ? 2 : 1)} sq mi`)
/** To three meaningful digits: more would claim a precision no plan has. */
export const dollars = (value: number): string => `$${Number(value.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
/** The same for counts, and shorter for millions: "126,000" and "1.26M". */
export const threeDigits = (value: number): string => (value < 999_500 ? Number(value.toPrecision(3)).toLocaleString('en-US') : `${fixed(value / 1e6, Math.max(0, 2 - Math.floor(Math.log10(value / 1e6))))}M`)
/** In little room: "$246.9M". */
export const shortDollars = (value: number): string => `$${short(value)}`
export const short = (value: number): string => (value < 100_000 ? fixed(value, 0) : value < 1e6 ? `${fixed(value / 1000, 0)}K` : value < 1e9 ? `${fixed(value / 1e6, 1)}M` : `${fixed(value / 1e9, 1)}B`)
export const whole = (value: number): string => fixed(value, 0)
export const percent = (value: number): string => `${fixed(value, 1)}%`
/** A share that someone set. Those of older projects were worked out from others, so they have more digits than anyone typed. */
export const oneDecimal = (value: number): number => Number(value.toFixed(1))
export const layoverText = ({ layover }: { layover: { percent: number } }): string => `${oneDecimal(layover.percent)}% of revenue hours`
export const deadheadText = ({ deadheadPercent }: { deadheadPercent: number }): string => `${oneDecimal(deadheadPercent)}% of platform hours`
/** Square miles in a column of square miles. */
export const oneMile = (value: number): string => (value < 0.05 && value > 0 ? '< 0.1' : fixed(value, 1))
export const DAY_NAMES: Record<DayType, string> = { weekday: 'Weekday', saturday: 'Saturday', sunday: 'Sunday' }
/** Minutes after midnight on a clock. */
export const clock = (minutes: number) => {
  const hours = Math.floor(minutes / 60) % 24
  return { hour: hours % 12 || 12, minute: String(minutes % 60).padStart(2, '0'), pm: hours >= 12 }
}
/** "6:15 AM". */
export const timeLabel = (minutes: number): string => {
  const { hour, minute, pm } = clock(minutes)
  return `${hour}:${minute} ${pm ? 'PM' : 'AM'}`
}
/** A feed's date as a date field has it: YYYY-MM-DD. */
export const dashed = (date: string): string => date.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')
/** "NB" for Northbound. Other directions stay as they are. */
export const shortWay = (way: string): string => way.replace(/^(North|South|East|West)bound$/, (_, side: string) => `${side[0]}B`)
/** The same without rounding, for a value that someone set or that is round already. */
export const exactly = (unit: Unit, value: number): string => {
  const text = value.toLocaleString('en-US', { maximumFractionDigits: 3 })
  return unit === 'percent' ? `${text}%` : unit === 'dollars' ? `$${text}` : text
}
/** A figure of an area profile. */
export const amount = (unit: Unit, value: number): string =>
  (unit === 'percent' ? percent(value) : unit === 'dollars' ? `${dollars(value)}${value >= TOP_INCOME ? '+' : ''}` : unit === 'sqMi' ? squareMiles(value) : whole(value))
/** With its sign. None where it reads as nothing. */
export const signed = (change: number, text: (value: number) => string): string => (text(Math.abs(change)) === text(0) ? text(0) : `${change < 0 ? '−' : '+'}${text(Math.abs(change))}`)
