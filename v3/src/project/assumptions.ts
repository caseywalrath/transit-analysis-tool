// Numbers that a method takes as given and that a planner may see another way. Each is here once: Settings, the Method of a result
// and the questions of the analyses all read it from here. docs/adjusting.md says how to add one.
import { NO_LIMIT, USUAL_RIDING, type Riding } from '../engines/byTransit.ts'
import { USUAL_RIDE, USUAL_RULES } from '../engines/dispatch.ts'
import { USUAL_ADA_RIDE, USUAL_SAVED, type AdaRules } from '../engines/commingling.ts'
import { USUAL_ALLOWANCE, USUAL_ZONE_DEMAND, type ZoneDemand } from '../engines/microtransit.ts'
import { SUPPORTED, type Support } from '../engines/demand.ts'
import { USUAL_DEMAND, type Cases, type ParatransitDemand } from '../engines/paratransit.ts'
import { USUAL_ELASTICITIES, type Elasticities, type Range } from '../engines/ridership.ts'
import type { AnalysisKind, Study } from './types.ts'

/** `off` is what the most is called where it stands for no limit. An empty field means that too. */
export interface Assumption { usual: number; min: number; max: number; step: number; decimals?: number; unit?: string; off?: string }
const miles = (usual: number, max: number): Assumption => ({ usual, min: 0.05, max, step: 0.05, unit: 'mi' })
const perAcre = (usual: number): Assumption => ({ usual, min: 0.1, max: 500, step: 1 })
const elasticity = (usual: number): Assumption => ({ usual, min: usual < 0 ? -3 : 0, max: usual < 0 ? 0 : 3, step: 0.05 })
const [quarter, half, hour] = SUPPORTED as [Support, Support, Support]
const { trips, nearby, pace } = USUAL_ELASTICITIES
const { response, productivity } = USUAL_DEMAND
const { per1000 } = USUAL_ZONE_DEMAND
const perThousand = (usual: number): Assumption => ({ usual, min: 0.05, max: 50, step: 0.25 })
/** In percent, of a share from 0 to 1. */
const share = (usual: number, max: number): Assumption => ({ usual: 100 * usual, min: 0, max, step: 5, unit: '%' })
const respond = (usual: number): Assumption => ({ usual, min: 0, max: 2, step: 0.05 })

const EACH = {
  walkToStop: miles(USUAL_RIDING.toStop, 2),
  walkFromStop: miles(USUAL_RIDING.fromStop, 2),
  walkBetweenStops: miles(USUAL_RIDING.between, 1),
  transferTime: { usual: USUAL_RIDING.transferMin, min: 0, max: 30, step: 1, unit: 'min' },
  firstWait: { usual: USUAL_RIDING.firstWaitMin, min: 0, max: NO_LIMIT, step: 1, unit: 'min', off: 'No limit' },
  transfers: { usual: USUAL_RIDING.transfers, min: 0, max: 4, step: 1, decimals: 0 },
  homes15: perAcre(quarter.homes), jobs15: perAcre(quarter.jobs),
  homes30: perAcre(half.homes), jobs30: perAcre(half.jobs),
  homes60: perAcre(hour.homes), jobs60: perAcre(hour.jobs),
  tripsLow: elasticity(trips.low), tripsMiddle: elasticity(trips.middle), tripsHigh: elasticity(trips.high),
  nearbyLow: elasticity(nearby.low), nearbyMiddle: elasticity(nearby.middle), nearbyHigh: elasticity(nearby.high),
  paceLow: elasticity(pace.low), paceMiddle: elasticity(pace.middle), paceHigh: elasticity(pace.high),
  responseLow: respond(response[0]), responseMiddle: respond(response[1]), responseHigh: respond(response[2]),
  zoneTripsLow: perThousand(per1000[0]), zoneTripsMiddle: perThousand(per1000[1]), zoneTripsHigh: perThousand(per1000[2]),
  saturdayShare: share(USUAL_ZONE_DEMAND.saturday, 200), sundayShare: share(USUAL_ZONE_DEMAND.sunday, 200), hubShare: share(USUAL_ZONE_DEMAND.hub, 50),
  vehicleSpeed: { usual: USUAL_RULES.mph, min: 5, max: 60, step: 1, unit: 'mph' },
  vehicleSeats: { usual: USUAL_RULES.seats, min: 1, max: 30, step: 1, decimals: 0 },
  tripsServed: { ...share(USUAL_RULES.served, 100), min: 50 },
  boardingTime: { usual: USUAL_RIDE.boardMin, min: 0, max: 10, step: 0.5, unit: 'min' },
  rideTimes: { usual: USUAL_RIDE.rideShare, min: 1, max: 4, step: 0.1 },
  rideExtra: { usual: USUAL_RIDE.rideExtra, min: 0, max: 60, step: 5, unit: 'min' },
  savedLow: share(USUAL_SAVED[0], 100), savedMiddle: share(USUAL_SAVED[1], 100), savedHigh: share(USUAL_SAVED[2], 100),
  adaTripMiles: { usual: USUAL_ADA_RIDE.averageMi, min: 1, max: 40, step: 0.5, unit: 'mi' },
  // From the first minute to the last.
  adaWindow: { usual: 2 * USUAL_ADA_RIDE.window, min: 10, max: 60, step: 5, unit: 'min' },
  adaBoarding: { usual: USUAL_ADA_RIDE.boardMin, min: 0, max: 15, step: 0.5, unit: 'min' },
  adaRideTimes: { usual: USUAL_ADA_RIDE.rideShare, min: 1, max: 4, step: 0.1 },
  adaRideExtra: { usual: USUAL_ADA_RIDE.rideExtra, min: 0, max: 60, step: 5, unit: 'min' },
  vehicleAllowance: { usual: USUAL_ALLOWANCE, min: 1, max: 3, step: 0.05 },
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
  /** For rows of as many numbers. A row can also have only one. */
  columns?: readonly string[]
  rows: readonly AssumptionRow[]
  /** Along a row, or down a column, the usual numbers only rise or only fall. Any others have to as well. */
  order?: 'across' | 'down'
}
export type AssumptionGroupId = 'riding' | 'supported' | 'elasticity' | 'paratransitDemand' | 'zoneDemand' | 'zoneVehicles' | 'commingling'
export const GROUPS: Readonly<Record<AssumptionGroupId, AssumptionGroup>> = {
  riding: {
    title: 'Transit trip assumptions', in: ['reach', 'times', 'flows'],
    rows: [{ label: 'Walk to a stop', ids: ['walkToStop'] }, { label: 'Longest first wait', ids: ['firstWait'] }, { label: 'Walk from a stop', ids: ['walkFromStop'] }, { label: 'Walk to transfer', ids: ['walkBetweenStops'], also: ['stops'] }, { label: 'Transfer time', ids: ['transferTime'], also: ['stops'] }, { label: 'Transfers', ids: ['transfers'] }],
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
  zoneDemand: {
    title: 'Microtransit demand', in: ['microtransit', 'commingling'], columns: ['Low', 'Typical', 'High'], order: 'across',
    rows: [
      { label: 'Trips per 1,000 residents and jobs', ids: ['zoneTripsLow', 'zoneTripsMiddle', 'zoneTripsHigh'] },
      { label: 'Saturday trips, of a weekday', ids: ['saturdayShare'] }, { label: 'Sunday trips, of a weekday', ids: ['sundayShare'] }, { label: 'Trip ends at the hub', ids: ['hubShare'] },
    ],
  },
  zoneVehicles: {
    title: 'Demand-response vehicles', in: ['microtransit', 'commingling'],
    rows: [
      { label: 'Average speed', ids: ['vehicleSpeed'] }, { label: 'Seats', ids: ['vehicleSeats'] }, { label: 'Trips served', ids: ['tripsServed'] }, { label: 'Boarding time', ids: ['boardingTime'] },
      { label: 'Longest ride, times direct', ids: ['rideTimes'] }, { label: 'Longest ride, added time', ids: ['rideExtra'] }, { label: 'Vehicle allowance', ids: ['vehicleAllowance'] },
    ],
  },
  commingling: {
    title: 'Commingling', in: ['commingling'], columns: ['Low', 'Typical', 'High'], order: 'across',
    rows: [
      { label: 'Paratransit hours saved', ids: ['savedLow', 'savedMiddle', 'savedHigh'] }, { label: 'Average ADA trip', ids: ['adaTripMiles'] }, { label: 'ADA pickup window', ids: ['adaWindow'] },
      { label: 'ADA boarding time', ids: ['adaBoarding'] }, { label: 'ADA ride, times direct', ids: ['adaRideTimes'] }, { label: 'ADA ride, added time', ids: ['adaRideExtra'] },
    ],
  },
}

/** The rows of a group that an analysis goes by. */
export const rowsIn = (id: AssumptionGroupId, kind: AnalysisKind): readonly AssumptionRow[] =>
  GROUPS[id].rows.filter(({ also }) => GROUPS[id].in.includes(kind) || also?.includes(kind))

type Assuming = Pick<Study, 'assumptions' | 'tenMinute'>
export const assumed = ({ assumptions }: Assuming, id: AssumptionId): number => assumptions?.[id] ?? ASSUMPTIONS[id].usual
/** What stands for no limit, where the number does now. */
export const offText = (study: Assuming, id: AssumptionId): string | null => { const { off, max } = ASSUMPTIONS[id]; return off && assumed(study, id) >= max ? off : null }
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
  ({ toStop: assumed(study, 'walkToStop'), fromStop: assumed(study, 'walkFromStop'), between: assumed(study, 'walkBetweenStops'), transfers: assumed(study, 'transfers'), transferMin: assumed(study, 'transferTime'), firstWaitMin: assumed(study, 'firstWait') })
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
export function zoneDemandOf(study: Assuming): ZoneDemand {
  const [low, middle, high] = GROUPS.zoneDemand.rows[0]!.ids
  return { per1000: [assumed(study, low!), assumed(study, middle!), assumed(study, high!)], saturday: assumed(study, 'saturdayShare') / 100, sunday: assumed(study, 'sundayShare') / 100, hub: assumed(study, 'hubShare') / 100 }
}
export const adaRulesOf = (study: Assuming): AdaRules =>
  ({ averageMi: assumed(study, 'adaTripMiles'), window: assumed(study, 'adaWindow') / 2, boardMin: assumed(study, 'adaBoarding'), rideShare: assumed(study, 'adaRideTimes'), rideExtra: assumed(study, 'adaRideExtra') })
/** Shares from 0 to 1. */
export const savedOf = (study: Assuming): Cases => [assumed(study, 'savedLow') / 100, assumed(study, 'savedMiddle') / 100, assumed(study, 'savedHigh') / 100]
/** What on-demand vehicles can do and what their riders are promised. The allowance is no part of it, since only the page needs that. */
export const vehicleRulesOf = (study: Assuming) => ({
  mph: assumed(study, 'vehicleSpeed'), seats: assumed(study, 'vehicleSeats'), served: assumed(study, 'tripsServed') / 100, boardMin: assumed(study, 'boardingTime'),
  rideShare: assumed(study, 'rideTimes'), rideExtra: assumed(study, 'rideExtra'),
})
