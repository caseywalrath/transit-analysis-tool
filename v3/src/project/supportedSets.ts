// Whose densities the ratings of supported service go by: published ones, or those of a network. docs/adjusting.md says how each was read.
import { SUPPORTED, type Support } from '../engines/demand.ts'
import { FEW_RUNNING, type Tuned } from '../engines/tuning.ts'
import { ASSUMPTIONS, assume, GROUPS, limitsOf } from './assumptions.ts'
import type { Study } from './types.ts'

export interface SupportedSet {
  id: string
  name: string
  link: string
  /** The least residents and jobs per acre for High, Medium and Low, a job counting as two residents. */
  densities: readonly [number, number, number]
}
export const SUPPORTED_SETS: readonly SupportedSet[] = [
  { id: 'usual', name: 'Rhode Island standards', link: 'https://www.cdta.org/sites/default/files/CDTA%20TDP%202025%20Standards.pdf', densities: [26, 13, 6.5] },
  { id: 'review', name: 'Rhode Island market review', link: 'https://www.ripta.com/wp-content/uploads/2020/12/ripta_market_review_v7.pdf', densities: [31, 15.5, 8] },
  { id: 'fortWorth', name: 'Fort Worth market study', link: 'https://www.fortworthtexas.gov/files/assets/public/tpw/documents/tmfw-3-market.pdf', densities: [30, 15, 10] },
]

type Rated = Pick<Study, 'assumptions' | 'tuned'>
const isSame = (a: readonly Support[], b: readonly Support[]) => a.every(({ density, every }, i) => density === b[i]!.density && every === b[i]!.every)
/** Every published density is for these frequencies. */
const limitsIn = ({ densities }: SupportedSet): Support[] => SUPPORTED.map(({ every }, i) => ({ every, density: densities[i]! }))
/** The one that a project uses as it is. Null for numbers of its own. */
export const supportedSet = (study: Rated): SupportedSet | null => SUPPORTED_SETS.find((set) => isSame(limitsIn(set), limitsOf(study))) ?? null
/** The network that the numbers come from, unless one of them was changed since. */
export const tunedNow = (study: Rated): Study['tuned'] | null => (study.tuned && isSame(study.tuned.limits, limitsOf(study)) ? study.tuned : null)

/** In words. */
export const supportedFrom = (study: Rated): string => { const tuned = tunedNow(study); return tuned ? `Tuned to ${tuned.name}` : supportedSet(study)?.name ?? 'Your own' }

function setLimits(draft: { study: Study }, limits: readonly Support[]): void {
  GROUPS.supported.rows.forEach(({ ids: [density, every] }, i) => { assume(draft, density!, limits[i]!.density); assume(draft, every!, limits[i]!.every) })
}
export function applySupportedSet(draft: { study: Study }, set: SupportedSet): void {
  setLimits(draft, limitsIn(set))
  delete draft.study.tuned
}
/** A rating that too few routes say anything about keeps the usual density. */
export function applyTuned(draft: { study: Study }, name: string, found: readonly Tuned[]): void {
  const limits = limitsOf(draft.study).map(({ every }, i): Support => {
    const { usual, min, max } = ASSUMPTIONS[GROUPS.supported.rows[i]!.ids[0]!]
    return { every, density: Math.min(max, Math.max(min, found[i]!.density ?? usual)) }
  })
  setLimits(draft, limits)
  draft.study.tuned = { name, limits, routes: found.map(({ routes }) => routes) }
}
/** The ratings that kept the usual density, as places in the list. */
export const untuned = ({ routes }: NonNullable<Study['tuned']>): number[] => routes.flatMap((count, i) => (count < FEW_RUNNING ? [i] : []))
/** The first rating that asks for less than the one after it, which then never comes up. */
export const outOfOrder = (study: Rated): number | null => {
  const limits = limitsOf(study)
  const at = limits.findIndex(({ density }, i) => i + 1 < limits.length && density <= limits[i + 1]!.density)
  return at < 0 ? null : at
}
