import { blockWeightedFractions } from '../src/engines/apportion.ts'
import { checkGolden } from './golden.ts'

await checkGolden(
  'apportion',
  { 'Apportion.blockWeightedFractions': blockWeightedFractions },
  { skip: { 'Apportion.methodLabel': 'on-screen text belongs to the interface' } },
)
