// An answer stays on screen while its inputs change, for as long as it waits to be run again. What it says of itself is what it was asked.
import type { Result, Said } from './types.ts'

/** The inputs that figures, legends and tables name. */
export function saidOf({ kind, inputs }: Result): Said | undefined {
  if (kind === 'adaArea') return { basis: inputs.basis }
  if (kind === 'times') return { measure: inputs.measure, minutes: inputs.minutes }
  if (kind === 'routeReach') return { minutes: inputs.minutes }
  if (kind === 'demand' && inputs.without) return { under: !!inputs.without.under }
  return undefined
}
const known = new WeakMap<Result, Result>()
/** A result with the inputs that its answer is about, for whatever shows the answer. */
export function asAnswered<R extends Result>(result: R): R {
  const { said } = result
  const now = said && result.output && saidOf(result)
  if (!now || (said.basis === now.basis && said.measure === now.measure && said.minutes === now.minutes && said.under === now.under)) return result
  let own = known.get(result)
  if (!own) {
    const { under, ...others } = said
    const without = 'without' in result.inputs && result.kind === 'demand' ? { without: { ...result.inputs.without, under } } : {}
    // The usual one is not saved, so that it has to be put in place of another.
    const basis = result.kind === 'adaArea' ? { basis: said.basis } : {}
    known.set(result, own = { ...result, inputs: { ...result.inputs, ...others, ...without, ...basis } } as Result)
  }
  return own as R
}
