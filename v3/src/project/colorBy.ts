// Coloring the shapes of a layer by one of their columns. The classes are kept, so that a map looks the same without its file.
import { computeClassBreaks, formatBreakLabels } from '../engines/classBreaks.ts'
import { rampColors } from '../engines/palettes.ts'
import { textOf } from '../engines/gpkgFilter.ts'
import { ROUTE_COLORS } from './colors.ts'
import type { ColorBy } from './types.ts'

/** More shades than this cannot be told apart on a map, and more colors cannot be kept apart. */
const [CLASSES, VALUES] = [5, ROUTE_COLORS.length]
export const NO_DATA = '#b8bec8'
export const DEFAULT_RAMP = 'gnbu'

/** Null when almost every shape has a value of its own, as with names. */
export function colorBy(column: string, features: readonly { properties: Record<string, unknown> | null }[]): ColorBy | null {
  const uses = new Map<unknown, number>()
  let isNumber = true
  for (const { properties } of features) {
    const value = properties?.[column]
    if (value === undefined || value === null || value === '') continue
    isNumber &&= typeof value === 'number'
    uses.set(value, (uses.get(value) ?? 0) + 1)
  }
  if (!uses.size) return null
  if (isNumber) {
    const numbers = [...uses.keys()].sort((a, b) => (a as number) - (b as number)) as number[]
    if (numbers.length <= CLASSES) return { column, numbers: true, values: numbers.map(textOf) }
    const { breaks } = computeClassBreaks(numbers.flatMap((value) => Array<number>(uses.get(value)!).fill(value)), 'quantile', CLASSES)
    return { column, numbers: true, edges: [numbers[0]!, ...breaks, numbers.at(-1)!] }
  }
  const count = [...uses.values()].reduce((sum, one) => sum + one, 0)
  if (uses.size > VALUES && uses.size > count / 2) return null
  const values = [...uses].sort(([a, m], [b, n]) => n - m || textOf(a).localeCompare(textOf(b), 'en', { numeric: true })).slice(0, VALUES).map(([value]) => textOf(value))
  return { column, values, ...(uses.size > VALUES && { more: true }) }
}

export const classCount = ({ edges, values = [] }: ColorBy): number => (edges ? edges.length - 1 : values.length)
/** The classes from the least, or from the value used most, with those of any other value last. */
export function classesBy(by: ColorBy): { label: string; color: string }[] {
  const { edges, values = [], numbers, more, ramp = DEFAULT_RAMP, reverse = false, colors = [] } = by
  const count = classCount(by)
  const own = numbers ? rampColors(ramp, count, reverse) ?? rampColors(DEFAULT_RAMP, count, reverse)! : ROUTE_COLORS.map(({ value }) => value)
  return [
    ...(edges ? labelsOf(edges) : values.map((value) => (value === 'true' ? 'Yes' : value === 'false' ? 'No' : value))).map((label, i) => ({ label, color: colors[i] ?? own[i]! })),
    ...(more ? [{ label: 'Other', color: NO_DATA }] : []),
  ]
}
function labelsOf(edges: readonly number[]): string[] {
  const across = edges.at(-1)! - edges[0]!
  const text = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: across >= 20 ? 0 : across >= 2 ? 1 : 3 })
  return formatBreakLabels(edges.slice(1, -1), edges[0]!, edges.at(-1)!, text)
}
