// Numbers that a method takes as given and that a planner may see another way. Each is here once: Settings, the Method of a result
// and the questions of the analyses all read it from here. docs/adjusting.md says how to add one.
import { USUAL_RIDING, type Riding } from '../engines/byTransit.ts'
import { SUPPORTED, type Support } from '../engines/demand.ts'
import { USUAL_DEMAND, type Cases, type ParatransitDemand } from '../engines/paratransit.ts'
import { USUAL_ELASTICITIES, type Elasticities, type Range } from '../engines/ridership.ts'
import type { AnalysisKind, Study } from './types.ts'

export interface Assumption { usual: number; min: number; max: number; step: number; decimals?: number; unit?: string }
const miles = (usual: number, max: number): Assumption => ({ usual, min: 0.05, max, step: 0.05, unit: 'mi' })
const perAcre = (usual: number): Assumption => ({ usual, min: 0.1, max: 500, step: 1 })
const elasticity = (usual: number): Assumption => ({ usual, min: usual < 0 ? -3 : 0, max: usual < 0 ? 0 : 3, step: 0.05 })
const [quarter, half, hour] = SUPPORTED as [Support, Support, Support]
const { trips, nearby, pace } = USUAL_ELASTICITIES
const { response, productivity } = USUAL_DEMAND
const respond = (usual: number): Assumption => ({ usual, min: 0, max: 2, step: 0.05 })

const EACH = {
  walkToStop: miles(USUAL_RIDING.toStop, 2),
  walkFromStop: miles(USUAL_RIDING.fromStop, 2),
  walkBetweenStops: miles(USUAL_RIDING.between, 1),
  transferTime: { usual: USUAL_RIDING.transferMin, min: 0, max: 30, step: 1, unit: 'min' },
  transfers: { usual: USUAL_RIDING.transfers, min: 0, max: 4, step: 1, decimals: 0 },
  homes15: perAcre(quarter.homes), jobs15: perAcre(quarter.jobs),
  homes30: perAcre(half.homes), jobs30: perAcre(half.jobs),
  homes60: perAcre(hour.homes), jobs60: perAcre(hour.jobs),
  tripsLow: elasticity(trips.low), tripsMiddle: elasticity(trips.middle), tripsHigh: elasticity(trips.high),
  nearbyLow: elasticity(nearby.low), nearbyMiddle: elasticity(nearby.middle), nearbyHigh: elasticity(nearby.high),
  paceLow: elasticity(pace.low), paceMiddle: elasticity(pace.middle), paceHigh: elasticity(pace.high),
  responseLow: respond(response[0]), responseMiddle: respond(response[1]), responseHigh: respond(response[2]),
  productivityLow: elasticity(productivity[0]), productivityMiddle: elasticity(productivity[1]), productivityHigh: elasticity(productivity[2]),
} satisfies Record<string, Assumption>
export type AssumptionId = keyof typeof EACH
export const ASSUMPTIONS: Readonly<Record<AssumptionId, Assumption>> = EACH

export interface AssumptionRow {
  label: string
  ids: readonly AssumptionId[]
  /** Where more analyses go by it than by the others of its group. */
  also?: readonly AnalysisKind[]
}
/** A section of Settings, and the same of the Method of the results that go by it: a field for each row, or several side by side. */
export interface AssumptionGroup {
  title: string
  /** The analyses whose results change with it. */
  in: readonly AnalysisKind[]
  columns?: readonly string[]
  rows: readonly AssumptionRow[]
  /** Along a row, or down a column, the usual numbers only rise or only fall. Any others have to as well. */
  order?: 'across' | 'down'
}
export type AssumptionGroupId = 'riding' | 'supported' | 'elasticity' | 'paratransitDemand'
export const GROUPS: Readonly<Record<AssumptionGroupId, AssumptionGroup>> = {
  riding: {
    title: 'Trips by transit', in: ['reach', 'times'],
    rows: [{ label: 'Walk to a stop', ids: ['walkToStop'] }, { label: 'Walk from a stop', ids: ['walkFromStop'] }, { label: 'Walk to transfer', ids: ['walkBetweenStops'] }, { label: 'Transfer time', ids: ['transferTime'], also: ['stops'] }, { label: 'Transfers', ids: ['transfers'] }],
  },
  supported: {
    title: 'Supported frequency', in: ['demand', 'routeReach'], columns: ['Households per acre', 'Jobs per acre'], order: 'down',
    rows: [{ label: 'Every 15 min', ids: ['homes15', 'jobs15'] }, { label: 'Every 30 min', ids: ['homes30', 'jobs30'] }, { label: 'Every 60 min', ids: ['homes60', 'jobs60'] }],
  },
  elasticity: {
    title: 'Ridership elasticity', in: ['ridership'], columns: ['Low', 'Typical', 'High'], order: 'across',
    rows: [{ label: 'Trips', ids: ['tripsLow', 'tripsMiddle', 'tripsHigh'] }, { label: 'Demand nearby', ids: ['nearbyLow', 'nearbyMiddle', 'nearbyHigh'] }, { label: 'Minutes per mile', ids: ['paceLow', 'paceMiddle', 'paceHigh'] }],
  },
  paratransitDemand: {
    title: 'Paratransit demand', in: ['paratransit'], columns: ['Low', 'Typical', 'High'], order: 'across',
    rows: [{ label: 'Response to new area', ids: ['responseLow', 'responseMiddle', 'responseHigh'] }, { label: 'Productivity by area', ids: ['productivityLow', 'productivityMiddle', 'productivityHigh'] }],
  },
}

/** The rows of a group that an analysis goes by. */
export const rowsIn = (id: AssumptionGroupId, kind: AnalysisKind): readonly AssumptionRow[] =>
  GROUPS[id].rows.filter(({ also }) => GROUPS[id].in.includes(kind) || also?.includes(kind))

type Assuming = Pick<Study, 'assumptions' | 'tenMinute'>
export const assumed = ({ assumptions }: Assuming, id: AssumptionId): number => assumptions?.[id] ?? ASSUMPTIONS[id].usual
/** Only what is not usual is saved, so that a better default reaches every project that never chose its own. */
export function assume({ study }: { study: Study }, id: AssumptionId, value: number): void {
  const { [id]: _, ...others } = study.assumptions ?? {}
  const next: Study['assumptions'] = value === ASSUMPTIONS[id].usual ? others : { ...others, [id]: value }
  if (Object.keys(next).length) study.assumptions = next
  else delete study.assumptions
}
/** What a number can be now: where its group has an order, between its neighbors. */
export function limitsNow(study: Assuming, { rows, order }: AssumptionGroup, row: number, column: number): { min: number; max: number } {
  const id = rows[row]!.ids[column]!
  let { min, max } = ASSUMPTIONS[id]
  if (id === 'homes15' || id === 'jobs15') max = Math.min(max, study.tenMinute?.[id === 'homes15' ? 'homes' : 'jobs'] ?? max)
  const beside = order === 'across' ? [rows[row]!.ids[column - 1], rows[row]!.ids[column + 1]] : order === 'down' ? [rows[row - 1]?.ids[column], rows[row + 1]?.ids[column]] : []
  for (const other of beside) {
    if (!other) continue
    if (ASSUMPTIONS[other].usual < ASSUMPTIONS[id].usual) min = Math.max(min, assumed(study, other))
    else max = Math.min(max, assumed(study, other))
  }
  return { min, max }
}

// ---- As the calculations take them ----

export const ridingOf = (study: Assuming): Riding =>
  ({ toStop: assumed(study, 'walkToStop'), fromStop: assumed(study, 'walkFromStop'), between: assumed(study, 'walkBetweenStops'), transfers: assumed(study, 'transfers'), transferMin: assumed(study, 'transferTime') })
export function limitsOf(study: Assuming): Support[] {
  const limits = GROUPS.supported.rows.map(({ ids: [homes, jobs] }, i) => ({ every: SUPPORTED[i]!.every, homes: assumed(study, homes!), jobs: assumed(study, jobs!) }))
  const { homes, jobs } = study.tenMinute ?? {}
  if (homes !== undefined && jobs !== undefined && homes > limits[0]!.homes && jobs > limits[0]!.jobs && homes <= ASSUMPTIONS.homes15.max && jobs <= ASSUMPTIONS.jobs15.max) {
    limits.unshift({ every: 10, homes, jobs })
  }
  return limits
}
export function elasticitiesOf(study: Assuming): Elasticities {
  const [ofTrips, ofNearby, ofPace] = GROUPS.elasticity.rows.map(({ ids: [low, middle, high] }): Range => ({ low: assumed(study, low!), middle: assumed(study, middle!), high: assumed(study, high!) }))
  return { trips: ofTrips!, nearby: ofNearby!, pace: ofPace! }
}
export function paratransitDemandOf(study: Assuming): ParatransitDemand {
  const [response, productivity] = GROUPS.paratransitDemand.rows.map(({ ids: [low, middle, high] }): Cases => [assumed(study, low!), assumed(study, middle!), assumed(study, high!)])
  return { response: response!, productivity: productivity! }
}
