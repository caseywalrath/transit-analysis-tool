// How the change of a figure of an area profile reads.
import type { Difference } from '../../engines/overTime.ts'
import type { Unit } from '../../engines/profile.ts'
import { percentChange } from '../../engines/routePairs.ts'
import { amount, percent, signed } from '../../format.ts'

export const UNCLEAR = 'Unclear'
const points = (value: number) => `${value.toFixed(1)} pts`
/** Percentages change by points, and everything else by percent. */
export const changeText = (unit: Unit, before: number, { change, isClear }: Difference): string => {
  if (isClear === false) return UNCLEAR
  if (unit === 'percent') return signed(change, points)
  const share = percentChange(before, before + change)
  return share === null ? signed(change, (value) => amount(unit, value)) : signed(share, percent)
}
/** The same as it is, with its margin of error. */
export const exactChange = (unit: Unit, { change }: Difference, margin: number | undefined): string => {
  const text = (value: number) => (unit === 'percent' ? points(value) : amount(unit, value))
  return `${signed(change, text)}${margin === undefined ? '' : ` ± ${text(margin)}`}`
}
