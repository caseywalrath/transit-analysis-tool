// What each analysis is for, in a sentence, and what a project needs for it, shown on hover.
import type { AnalysisKind } from '../project/types.ts'

export const ABOUT: Record<AnalysisKind, string> = {
  adaArea: 'Where does the ADA require paratransit, who lives there, and what would its trips cost?',
  paratransit: 'Who is in the ADA paratransit area, and what would its trips cost after a change?',
  microtransit: 'What trips, vehicles and cost would an on-demand zone have?',
  commingling: 'Would ADA trips on a zone’s vehicles cost less?',
  areaProfile: 'Who lives and works here?',
  coverage: 'Where, when and how often does transit run, and who is near it?',
  reach: 'How far can people get in a given time, and how long do trips take?',
  equity: 'Who gains or loses service under the proposal?',
  demand: 'Where do households and jobs support more service, and what does each route connect?',
  flows: 'Where do residents work, and where do workers live?',
  routeReach: 'How much service do residents and jobs along each route support, and what does it connect?',
  times: 'How many jobs can each part of the map reach, or how long is the trip to a place?',
  frequency: 'What runs along each street or corridor, and when?',
  cost: 'What vehicles, hours and funding does this network require?',
  ridership: 'How could the proposal change average weekday boardings?',
  stops: 'How are stops spaced, served and connected?',
}

const ROUTE = 'Needs a transit route'
const POLYGON = 'Needs a polygon'
/** Shown on one that a project has nothing for. */
export const NEEDS: Record<AnalysisKind, string> = {
  adaArea: ROUTE, paratransit: ROUTE, coverage: ROUTE, equity: ROUTE, times: ROUTE, frequency: ROUTE, cost: ROUTE, ridership: ROUTE, stops: ROUTE,
  microtransit: POLYGON, commingling: POLYGON, flows: POLYGON,
  areaProfile: 'Needs a feature or transit route', demand: 'Needs a feature or transit route', reach: 'Needs a point or stop', routeReach: 'Needs a transit route or line',
}
