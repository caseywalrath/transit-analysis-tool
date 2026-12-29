import type { Membership } from '../../project/types.ts'

/** The networks that a transit route can be in. */
export const NETWORK_OPTIONS: { value: Membership; label: string }[] = [{ value: 'proposed', label: 'Proposed' }, { value: 'existing', label: 'Existing' }, { value: 'both', label: 'Existing and proposed' }]
/** Those of a transit route in a feed, which can also be in neither. */
export const FEED_NETWORK_OPTIONS: { value: Membership | 'none'; label: string }[] = [...NETWORK_OPTIONS, { value: 'none', label: 'None' }]
