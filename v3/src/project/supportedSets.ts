// Published densities that support each frequency, to start from instead of the usual ones. docs/adjusting.md says how each was read.
import { assume, assumed, type AssumptionId } from './assumptions.ts'
import type { Study } from './types.ts'

type Pair = readonly [homes: number, jobs: number]
export interface SupportedSet {
  id: string
  name: string
  link: string
  /** Households and jobs per acre. */
  ten: Pair | null
  fifteen: Pair
  thirty: Pair
  sixty: Pair
}
const FORT_WORTH = 'https://www.fortworthtexas.gov/files/assets/public/tpw/documents/tmfw-3-market.pdf'
const CDTA = 'https://www.cdta.org/sites/default/files/CDTA%20TDP%202025%20Standards.pdf'
/** The least that both market studies ask for: 45 and 47 residents per acre, at 2.2 residents per household, and 25 and 24 jobs. */
export const TEN: Pair = [21, 25]
export const TEN_LINK = FORT_WORTH
const USUAL = { link: CDTA, fifteen: [12, 13], thirty: [6, 8], sixty: [3, 4] } as const
export const SUPPORTED_SETS: readonly SupportedSet[] = [
  { id: 'usual', name: 'Rhode Island standards', ten: null, ...USUAL },
  { id: 'usualTen', name: 'Rhode Island, 10-minute tier added', ten: TEN, ...USUAL },
  { id: 'review', name: 'Rhode Island market review', link: 'https://www.ripta.com/wp-content/uploads/2020/12/ripta_market_review_v7.pdf', ten: [21, 24], fifteen: [14, 16], thirty: [7, 8], sixty: [4, 4] },
  { id: 'fortWorth', name: 'Fort Worth market study', link: FORT_WORTH, ten: TEN, fifteen: [14, 15], thirty: [7, 10], sixty: [5, 5] },
]

const IDS = { fifteen: ['homes15', 'jobs15'], thirty: ['homes30', 'jobs30'], sixty: ['homes60', 'jobs60'] } as const satisfies Record<string, readonly [AssumptionId, AssumptionId]>
const TIERS = ['fifteen', 'thirty', 'sixty'] as const
type Densities = Pick<Study, 'assumptions' | 'tenMinute'>
/** The one that a project uses as it is. Null for numbers of its own. */
export function supportedSet(study: Densities): SupportedSet | null {
  const { homes, jobs } = study.tenMinute ?? {}
  return SUPPORTED_SETS.find(({ ten, ...tiers }) => homes === ten?.[0] && jobs === ten?.[1] && TIERS.every((tier) => IDS[tier].every((id, i) => assumed(study, id) === tiers[tier][i]))) ?? null
}
export function applySupportedSet(draft: { study: Study }, { ten, ...tiers }: SupportedSet): void {
  for (const tier of TIERS) IDS[tier].forEach((id, i) => assume(draft, id, tiers[tier][i]!))
  addTen(draft, ten)
}
export function addTen({ study }: { study: Study }, ten: Pair | null = TEN): void {
  if (ten) study.tenMinute = { homes: ten[0], jobs: ten[1] }
  else delete study.tenMinute
}
