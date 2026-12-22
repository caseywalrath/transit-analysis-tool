import { assembleChain, chainLines, findBranch, planRouteChain, routeChain } from '../src/engines/joinLines.ts'
import { lengthMi } from '../src/engines/paths.ts'
import { checkGolden } from './golden.ts'

const transit = 'transit details live on the transit route, not on the drawing'
const undo = 'undo replaces unmerge'

await checkGolden(
  'merge',
  {
    'App.mergeGeom.chainLines': chainLines,
    'App.mergeGeom.findBranch': findBranch,
    'App.mergeGeom.lengthMi': lengthMi,
    'App.mergeGeom.planRouteChain': planRouteChain,
    'App.mergeGeom.assembleChain': assembleChain,
    'App.mergeGeom.routeChain': routeChain
  },
  {
    tolerance: { relative: 1e-5, why: 'one Earth radius everywhere; the recorded one was rounded' },
    skip: {
      'App.mergeAttrs.hasValue': transit,
      'App.mergeAttrs.fieldHasValue': transit,
      'App.mergeAttrs.mergeAttributes': transit,
      'App.mergeAttrs.reversalWarnings': transit,
      'App.mergeHistory.fingerprintFeature': undo,
      'App.mergeHistory.stableStringify': undo,
      'App.mergeHistory.stopChanges': undo,
      'App.mergeHistory.restoreStopRefs': undo,
      'App.mergeHistory.validateHistory': undo,
      'App.mergeHistory.stripHistory': undo
    }
  }
)
