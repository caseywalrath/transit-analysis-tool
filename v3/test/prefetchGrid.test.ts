import { checkGolden } from './golden.ts'
import {
  coverRect,
  orderByDistance,
  reachBox,
  squareKey,
  squareRect,
  squaresForBox,
  squaresForBoxes,
  squaresToFetch,
} from '../src/engines/prefetchGrid.ts'

const byName = { squareKey, squaresForBox, squaresForBoxes, squareRect, reachBox, orderByDistance, squaresToFetch, coverRect }
type Name = keyof typeof byName

// The recorded cases hold the thrown message, not a return value. This runs the named function and
// returns its message, or null when it does not throw. The engine has no test hook of its own.
function errorOf(name: Name, args: unknown[]): string | null {
  const run: (...values: never[]) => unknown = byName[name]
  try {
    run(...(args as never[]))
    return null
  } catch (error) {
    return (error as Error).message
  }
}

await checkGolden('prefetch-grid', {
  'PrefetchGrid.squareKey': squareKey,
  'PrefetchGrid.squaresForBox': squaresForBox,
  'PrefetchGrid.squaresForBoxes': squaresForBoxes,
  'PrefetchGrid.squareRect': squareRect,
  'PrefetchGrid.reachBox': reachBox,
  'PrefetchGrid.orderByDistance': orderByDistance,
  'PrefetchGrid.squaresToFetch': squaresToFetch,
  'PrefetchGrid.coverRect': coverRect,
  'PrefetchGrid._test.error': (name: Name, args: unknown[]) => errorOf(name, args),
})
