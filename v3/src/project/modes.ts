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

/** The mode of a feed's route_type, of which hundreds are used in Europe. */
export function modeOfType(text: string): Mode {
  const type = /^\d+$/.test(text) ? Number(text) : 3
  if (type >= 100) {
    const hundred = Math.floor(type / 100)
    return ({ 1: 'commuterRail', 4: 'subway', 9: 'streetcar', 10: 'ferry', 12: 'ferry', 13: 'gondola', 14: 'gondola' } as Record<number, Mode>)[hundred] ?? 'bus'
  }
  return ({ 0: 'lightRail', 1: 'subway', 2: 'commuterRail', 4: 'ferry', 5: 'streetcar', 6: 'gondola', 7: 'gondola', 12: 'subway' } as Record<number, Mode>)[type] ?? 'bus'
}
/** The route_type that every program knows. */
export const TYPES: Record<Mode, string> = { bus: '3', brt: '3', lightRail: '0', streetcar: '0', subway: '1', commuterRail: '2', ferry: '4', gondola: '6' }
