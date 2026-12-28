// What an agency says about its own ADA paratransit. The figures of the whole country stand in for what it has not said, but for no count of trips.
import { NATIONAL } from '../engines/paratransit.ts'
import { USUAL_ADA } from '../engines/serviceHours.ts'
import { HEXAGON_ACRES, ringOf } from '../engines/hexagons.ts'
import type { AdaGrowth, AgencyParatransit, ParatransitResult, ParatransitWho, Parts, Study } from './types.ts'

/** Farther than the rule lets an agency widen a corridor, since some serve more than the rule asks. A published study went up to this. */
export const MOST_PARATRANSIT_MILES = 3

/** `trips` and `vehicles` are null until someone types them. Vehicles then follow from the revenue hours. */
export interface Agency { trips: number | null; year: number; perRevenueHour: number; perHour: number; vehicles: number | null; miles: number }
export const agencyOf = ({ paratransit }: Pick<Study, 'paratransit'>): Agency =>
  ({ trips: null, year: NATIONAL.year, perRevenueHour: NATIONAL.perRevenueHour, perHour: NATIONAL.perHour, vehicles: null, miles: USUAL_ADA.miles, ...paratransit })
/** Until another one is chosen, trips are of the year that they were counted in. */
export const yearOf = ({ year }: AdaGrowth, study: Pick<Study, 'paratransit'>): number => year ?? agencyOf(study).year
/** Trips of the year that is meant for each one counted. */
export const growthOf = (inputs: AdaGrowth, study: Pick<Study, 'paratransit'>): number => (1 + (inputs.growth ?? 0) / 100) ** (yearOf(inputs, study) - agencyOf(study).year)
/** What was typed stays, also when it is the same as that of the country. */
export function setAgency({ study }: { study: Study }, name: keyof AgencyParatransit, value: number | null): void {
  const { [name]: _, ...others } = study.paratransit ?? {}
  const next: AgencyParatransit = value === null ? others : { ...others, [name]: value }
  if (Object.keys(next).length) study.paratransit = next
  else delete study.paratransit
}

export interface MappedParatransit { id: number; parts: Parts; acres: number; /** In the area, of those that the map is about. */ count: number; /** In a year, of the typical case. Null where the map is not about them. */ trips: number | null; /** Trips, or of those that the map is about, in all of the hexagon. */ perSqMi: number }
export const WHO: { value: ParatransitWho; label: string }[] = [{ value: 'walking', label: 'Difficulty walking' }, { value: 'over64', label: '65 and over' }, { value: 'residents', label: 'Residents' }, { value: 'jobs', label: 'Jobs' }]
/** Who the map is about. Those that trips are for, when it is about trips. */
export const whoIn = ({ shows, who }: Pick<ParatransitResult, 'shows' | 'who'>): ParatransitWho => (shows === 'demand' ? who : 'walking')
export const whoLabel = (result: Pick<ParatransitResult, 'shows' | 'who' | 'output'>): string => { const who = whoIn(result); return who === 'walking' && result.output?.byResidents ? 'Residents' : WHO.find(({ value }) => value === who)!.label }
/** Who is in the area, or where its trips would begin, going by who has difficulty walking. */
export function mappedParatransit(result: Pick<ParatransitResult, 'output' | 'estimate' | 'shows' | 'who'>): MappedParatransit[] {
  const { output, shows } = result
  const who = whoIn(result)
  const estimate = shows === 'cost' ? result.estimate : undefined
  return output?.hexagons.flatMap((one): MappedParatransit[] => {
    const { kept, gained = 0, perSqMi } = who === 'walking' ? one : one[who] ?? { kept: 0, perSqMi: 0 }
    const [count, cut] = [kept + gained, output.cuts?.[one.id]]
    if (!(count > 0)) return []
    const trips = estimate ? kept * estimate.each.kept + gained * estimate.each.gained : null
    return [{ id: one.id, parts: cut?.parts ?? [[ringOf(output.grid, one.id)]], acres: cut?.acres ?? HEXAGON_ACRES, count, trips, perSqMi: trips === null ? perSqMi : (perSqMi * trips) / count }]
  }) ?? []
}
