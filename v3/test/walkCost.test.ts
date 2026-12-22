import { nodeTier, penaltyKm, roadTier } from '../src/engines/walkCost.ts'
import { checkGolden } from './golden.ts'

await checkGolden('walk-cost', { 'WalkCost.roadTier': roadTier, 'WalkCost.nodeTier': nodeTier, 'WalkCost.penaltyKm': penaltyKm })
