// What each analysis is for, in a sentence, shown on hover.
import type { AnalysisKind } from '../project/types.ts'

export const ABOUT: Record<AnalysisKind, string> = {
  areaProfile: 'Who lives and works around features or transit routes: residents, jobs, income, age, vehicles and commuting.',
  coverage: 'What share of residents and jobs is near a stop, and near one with frequent trips.',
  reach: 'How far people get from a point within a set time, on foot or also by transit, and who is there.',
  demand: 'Where transit has the most possible riders, and how often it could run there.',
  routeScores: 'How well transit routes connect the people and jobs near them, and how much demand they have.',
  times: 'How long trips by transit take between places, to one from everywhere, or how many jobs are within reach.',
  cost: 'What transit routes take to run: trips, vehicles, revenue hours and cost per year.',
  stops: 'Trips, frequency and spacing at each stop, and how long transfers take.',
}
