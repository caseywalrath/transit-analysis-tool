import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planarizeConnectors, pointToSegmentKm, segmentIntersection, splitChain } from '../src/engines/connectorGraph.ts'
import { checkGolden } from './golden.ts'

await checkGolden('connector-graph', {
  'ConnectorGraph.segmentIntersection': segmentIntersection,
  'ConnectorGraph.pointToSegmentKm': pointToSegmentKm,
  'ConnectorGraph.splitChain': splitChain,
  'ConnectorGraph.planarizeConnectors': planarizeConnectors,
})

// No recorded case welds with an empty street list. Worked by hand: the connector's own edge is the only
// pool entry and it is skipped for its own connector, so both ends are orphans with no nearest street.
test('connector-graph: weld with no candidate streets reports infinite distance', () => {
  const result = planarizeConnectors(
    [{ id: 'c', coords: [[-105, 39], [-105.001, 39.001]] }],
    [],
    { snapToleranceKm: 0.01, weldVertices: true, splitCrossings: false },
  )
  assert.deepEqual(result.joins, [])
  assert.deepEqual(result.removeSegIds, [])
  assert.deepEqual(result.orphans, [
    { connectorId: 'c', point: [-105, 39], nearestKm: Infinity },
    { connectorId: 'c', point: [-105.001, 39.001], nearestKm: Infinity },
  ])
})
