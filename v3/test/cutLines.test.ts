import { cutAt, cutSection, isLoop, joinPieces, locate, partitionWaypoints, sectionBetween, snapToVertex, waypointCut } from '../src/engines/cutLines.ts'
import { lengthMi } from '../src/engines/paths.ts'
import { checkGolden } from './golden.ts'

const transit = 'transit details live on the transit route, not on the drawing'

await checkGolden(
  'split',
  {
    'App.splitGeom.cutAt': cutAt,
    'App.splitGeom.locate': locate,
    'App.splitGeom.snapToVertex': snapToVertex,
    'App.splitGeom.partitionWaypoints': partitionWaypoints,
    'App.splitGeom.isLoop': isLoop,
    'App.splitGeom.lengthMi': lengthMi,
    'App.splitGeom.joinPieces': joinPieces,
    'App.splitGeom.sectionBetween': sectionBetween,
    'App.splitGeom.cutSection': cutSection,
    'App.splitGeom.waypointCut': waypointCut
  },
  {
    tolerance: { relative: 1.3e-3, why: 'one Earth radius everywhere; splitting used to measure 0.12% longer than everything else' },
    skip: {
      'App.splitGeom.splitRunTime': transit, // run time
      'App.splitGeom.assignStops': transit, // stops belonging to routes
      'App.splitGeom.uniqueName': transit, // names
      'App.splitGeom.matchOppositeCuts': transit, // directions
      'App.splitGeom.pairPieces': transit, // directions
      'App.splitGeom.midpointOf': transit // only served pairing directions
    }
  }
)
