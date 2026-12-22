// The modes, in the order they are offered.
import type { Mode } from './types.ts'

export const MODE_NAMES: Record<Mode, string> = {
  bus: 'Bus',
  brt: 'BRT',
  lightRail: 'Light rail',
  streetcar: 'Streetcar',
  subway: 'Subway',
  commuterRail: 'Commuter rail',
  ferry: 'Ferry',
  gondola: 'Gondola',
}
