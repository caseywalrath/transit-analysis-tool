import { buildInterpolateColorExpr, buildStepColorExpr, computeClassBreaks, formatBreakLabels } from '../src/engines/classBreaks.ts'
import { checkGolden } from './golden.ts'

await checkGolden('choropleth', {
  'App.choropleth.computeClassBreaks': computeClassBreaks,
  'App.choropleth.buildStepColorExpr': buildStepColorExpr,
  'App.choropleth.buildInterpolateColorExpr': buildInterpolateColorExpr,
  'App.choropleth.formatBreakLabels': formatBreakLabels,
})
