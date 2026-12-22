import { MODE_NAMES } from '../../project/modes.ts'
import type { Mode } from '../../project/types.ts'

export const MODES = (Object.entries(MODE_NAMES) as [Mode, string][]).map(([value, label]) => ({ value, label }))
