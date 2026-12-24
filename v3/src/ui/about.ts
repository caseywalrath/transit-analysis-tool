// What each analysis is for, in a sentence, shown on hover.
import type { AnalysisKind } from '../project/types.ts'

export const ABOUT: Record<AnalysisKind, string> = {
  areaProfile: 'Who lives and works here?',
  coverage: 'How many residents and jobs are near transit, by frequency?',
  reach: 'Where can someone travel from here within a given time?',
  equity: 'Who gains or loses service under the proposal?',
  demand: 'Where do households and jobs support more frequent service?',
  routeReach: 'What can the average nearby resident reach on this route without transfers?',
  times: 'How long do trips take, and how many jobs can people reach?',
  frequency: 'Where, when and how often does transit run?',
  cost: 'What vehicles, hours and funding does this network require?',
  ridership: 'How could the proposal change average weekday boardings?',
  stops: 'How are stops spaced, served and connected?',
}
