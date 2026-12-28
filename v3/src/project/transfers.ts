// What a map, a table and a panel of transfer places share. Its rows are the places first, then the crossings without a transfer.
import { PLACE_FT } from '../engines/transfers.ts'
import { usualOf } from '../engines/transferPlaces.ts'
import type { LngLat, StopsResult, TransferChange, TransfersFound, WaitEnd } from './types.ts'

export const showsTransfers = ({ inputs }: Pick<StopsResult, 'inputs'>): boolean => inputs.show === 'transfers'
export const placeFtOf = ({ placeFt = PLACE_FT }: Pick<StopsResult['inputs'], 'placeFt'>): number => placeFt

/** Up to and including each, in minutes. */
const WAITS = [5, 10, 20, 30]
export const WAIT_CLASSES = [`Up to ${WAITS[0]} min`, ...WAITS.slice(1).map((end, i) => `${WAITS[i]}–${end} min`), `Over ${WAITS.at(-1)} min`]
/** Worse than the longest wait. */
export const NO_TRANSFER = 'Crossing without transfer'
/** Null where nothing leaves in time. */
export const waitClass = (wait: number | null): number | null => (wait === null ? null : WAITS.filter((end) => wait > end).length)

export interface TransferDot { key: string; at: number | null; place: LngLat; /** Of the most trips, from 0 to 1. Null for a crossing. */ share: number | null }
export function transferDots({ places, crossings }: TransfersFound): TransferDot[] {
  const most = Math.max(1, ...places.map(({ trips }) => trips))
  return [
    ...places.map(({ key, at, wait, trips }) => ({ key, at: waitClass(wait), place: at, share: trips / most })),
    ...crossings.map(({ at }, i) => ({ key: `crossing ${i}`, at: WAIT_CLASSES.length, place: at, share: null })),
  ]
}

export interface ChangeShown { place: number; from: WaitEnd; to: WaitEnd; changes: number; usual: number; shortest: number; longest: number; feet: number; first: number; last: number; lastArrival: number; isEstimate: boolean }
export const changeShown = ({ ends }: TransfersFound, [place, from, to, changes, usual, shortest, longest, feet, first, last, lastArrival, isEstimate]: TransferChange): ChangeShown =>
  ({ place, from: ends[from]!, to: ends[to]!, changes, usual, shortest, longest, feet, first, last, lastArrival, isEstimate: !!isEstimate })
export const changesAtPlace = (found: TransfersFound, place: number): ChangeShown[] => found.changes.flatMap((one) => (one[0] === place ? [changeShown(found, one)] : []))
/** Of every change at every place. */
export const usualWait = ({ changes }: TransfersFound): number | null => usualOf(changes.map((one) => ({ changes: one[3], usual: one[4] })))
