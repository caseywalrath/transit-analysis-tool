import type { AdaStatus } from '../../project/types.ts'

/** Whether a transit route carries the requirement of ADA complementary paratransit. */
export const ADA_OPTIONS: { value: AdaStatus; label: string }[] = [{ value: 'required', label: 'Required' }, { value: 'exempt', label: 'Exempt' }]
/** Which hours of service the area is for. */
export const ADA_BASIS = { peak: 'Weekday peak', all: 'All service hours' } as const
