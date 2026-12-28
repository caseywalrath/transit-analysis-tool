// What a map of stops can be colored by, besides trips.
import type { StopsResult } from '../project/types.ts'

export type StopShade = 'trips' | NonNullable<StopsResult['shade']>
export const STOP_SHADES: readonly { value: StopShade; label: string }[] = [{ value: 'trips', label: 'Trips' }, { value: 'spacing', label: 'Spacing' }, { value: 'transfers', label: 'Transfer routes' }]

type Limits = Pick<StopsResult['inputs'], 'closeFt' | 'farFt'>
/** A quarter mile: about as far as most people are said to walk to a bus. */
export const FAR_FT = 1320
export const farOf = ({ closeFt, farFt = FAR_FT }: Limits): number => Math.max(closeFt, farFt)
export const SPACINGS = ['Close', 'Typical', 'Far'] as const
/** Of the closest of the next stops. Null where nothing goes on. */
export const spacingOf = (next: number | null, limits: Limits): number | null => (next === null ? null : next < limits.closeFt ? 0 : next <= farOf(limits) ? 1 : 2)
const feet = (value: number) => value.toLocaleString('en-US')
export const spacingLabels = (limits: Limits): string[] => [`Under ${feet(limits.closeFt)} ft`, `${feet(limits.closeFt)}–${feet(farOf(limits))} ft`, `Over ${feet(farOf(limits))} ft`]

/** Other transit routes nearby, from the fewest. */
export const TRANSFERS = [{ label: 'None', to: 0 }, { label: '1', to: 1 }, { label: '2–3', to: 3 }, { label: '4–7', to: 7 }, { label: '8 and over', to: Infinity }] as const
export const transfersOf = (count: number | undefined): number | null => (count === undefined ? null : TRANSFERS.findIndex(({ to }) => count <= to))
