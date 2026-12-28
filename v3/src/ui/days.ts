import { DAY_NAMES } from '../format.ts'
import type { DayType } from '../project/types.ts'

export { DAY_NAMES }
const SHORT: Record<DayType, string> = { weekday: 'Wkdy', saturday: 'Sat', sunday: 'Sun' }
/** As buttons in a panel. */
export const DAY_BUTTONS = (Object.keys(SHORT) as DayType[]).map((value) => ({ value, label: SHORT[value], full: DAY_NAMES[value] }))
export const DAYS = (Object.entries(DAY_NAMES) as [DayType, string][]).map(([value, label]) => ({ value, label }))
