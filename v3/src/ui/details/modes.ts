import type { Mode } from '../../project/types.ts'

export const MODES: { value: Mode; label: string }[] = [
  { value: 'bus', label: 'Bus' },
  { value: 'brt', label: 'BRT' },
  { value: 'lightRail', label: 'Light rail' },
  { value: 'streetcar', label: 'Streetcar' },
  { value: 'subway', label: 'Subway' },
  { value: 'commuterRail', label: 'Commuter rail' },
  { value: 'ferry', label: 'Ferry' },
  { value: 'gondola', label: 'Gondola' },
]
