// What each analysis is for, in a sentence, shown on hover.
import type { AnalysisKind } from '../project/types.ts'

export const ABOUT: Record<AnalysisKind, string> = {
  adaArea: 'Where does the ADA require complementary paratransit, and who lives there?',
  paratransit: 'What trips, hours and cost would ADA paratransit require after a change?',
  microtransit: 'What trips, vehicles and cost would an on-demand zone have?',
  commingling: 'Would ADA trips on a zone’s vehicles cost less?',
  areaProfile: 'Who lives and works here?',
  coverage: 'How many residents and jobs are near transit, by frequency?',
  reach: 'How far can someone get from these places in a given time?',
  equity: 'Who gains or loses service under the proposal?',
  demand: 'Where do households and jobs support more frequent service?',
  routeReach: 'What does each route connect its nearby residents to, without a transfer?',
  times: 'How many jobs can each part of the map reach, or how long is the trip to a place?',
  frequency: 'Where, when and how often does transit run?',
  cost: 'What vehicles, hours and funding does this network require?',
  ridership: 'How could the proposal change average weekday boardings?',
  stops: 'How are stops spaced, served and connected?',
}
