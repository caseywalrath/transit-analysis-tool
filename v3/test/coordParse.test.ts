import { parse } from '../src/engines/coordParse.ts'
import { checkGolden } from './golden.ts'

await checkGolden('coord-parse', { 'CoordParse.parse': parse })
