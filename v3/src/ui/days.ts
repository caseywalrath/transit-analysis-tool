import type { DayType } from '../project/types.ts'

export const DAY_NAMES: Record<DayType, string> = { weekday: 'Weekday', saturday: 'Saturday', sunday: 'Sunday' }
export const DAYS = (Object.entries(DAY_NAMES) as [DayType, string][]).map(([value, label]) => ({ value, label }))
