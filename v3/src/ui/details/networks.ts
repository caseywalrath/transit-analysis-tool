import type { Membership } from '../../project/types.ts'

/** The networks that a transit route can be in. */
export const NETWORK_OPTIONS: { value: Membership; label: string }[] = [{ value: 'proposed', label: 'Proposed' }, { value: 'existing', label: 'Existing' }, { value: 'both', label: 'Existing and proposed' }]
