// What each analysis is for, in a sentence, shown on hover.
import type { AnalysisKind } from '../project/types.ts'

export const ABOUT: Record<AnalysisKind, string> = {
  areaProfile: 'Who lives and works around features or transit routes: residents, jobs, income, age, vehicles and commuting.',
  coverage: 'What share of residents, jobs and groups of people is near a stop, by how often transit comes.',
  reach: 'How far people get from a point within a set time, on foot or also by transit, and who is there.',
  equity: 'Whether what a change to transit takes or brings falls more on minority or low-income residents than on others.',
  demand: 'Where transit has the most possible riders, and how often it could run there.',
  routeReach: 'How many residents and jobs each transit route connects people to, and how often it could run beside how often it does.',
  times: 'How long trips by transit take between places, to one from everywhere, or how many jobs are within reach.',
  frequency: 'How often transit comes on each street, with the trips of all transit routes there added up.',
  cost: 'What transit routes take to run: trips, vehicles, revenue hours and cost per year.',
  ridership: 'How many riders a change to a transit route or a new one would bring, from the riders that others have now.',
  stops: 'Trips, frequency and spacing at each stop, and how long transfers take.',
}
