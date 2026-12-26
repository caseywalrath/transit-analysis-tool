import { DAY_NAMES } from '../format.ts'
import type { DayType } from '../project/types.ts'

export { DAY_NAMES }
export const DAYS = (Object.entries(DAY_NAMES) as [DayType, string][]).map(([value, label]) => ({ value, label }))
