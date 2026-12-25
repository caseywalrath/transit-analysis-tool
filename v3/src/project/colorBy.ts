// Coloring the shapes of a layer by one of their columns. The classes are kept, so that a map looks the same without its file.
import { breaksFor, decimalsIn, endLabels, USUAL_CLASSES } from '../engines/classBreaks.ts'
import { classColors } from '../engines/palettes.ts'
import { textOf } from '../engines/gpkgFilter.ts'
import { ROUTE_COLORS } from './colors.ts'
import type { Classing, ColorBy } from './types.ts'

/** More colors than this cannot be kept apart. */
const VALUES = ROUTE_COLORS.length
/** For a shape without a value. It must not stand out from the base map. */
export const NO_DATA = '#b8bec8'
export const noDataOn = (dark: boolean): string => (dark ? '#4a505b' : NO_DATA)
export const DEFAULT_RAMP = 'gnbu'

/** Null when almost every shape has a value of its own, as with names. */
export function colorBy(column: string, features: readonly { properties: Record<string, unknown> | null }[], { method, count: classes }: Classing = {}): ColorBy | null {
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
    if (numbers.length <= USUAL_CLASSES) return { column, numbers: true, values: numbers.map(textOf) }
    const breaks = breaksFor(numbers.flatMap((value) => Array<number>(uses.get(value)!).fill(value)), !method || method === 'manual' ? 'natural' : method, classes)
    return { column, numbers: true, ...(method && { method }), ...(classes && { count: classes }), edges: [numbers[0]!, ...breaks, numbers.at(-1)!] }
  }
  // The number 1 and the text 1 look the same.
  const texts = new Map<string, number>()
  for (const [value, times] of uses) texts.set(textOf(value), (texts.get(textOf(value)) ?? 0) + times)
  const count = [...texts.values()].reduce((sum, one) => sum + one, 0)
  if (texts.size > VALUES && texts.size > count / 2) return null
  const values = [...texts].sort(([a, m], [b, n]) => n - m || a.localeCompare(b, 'en', { numeric: true })).slice(0, VALUES).map(([value]) => value)
  return { column, values, ...(texts.size > VALUES && { more: true }) }
}

export const classCount = ({ edges, values = [] }: ColorBy): number => (edges ? edges.length - 1 : values.length)
/** The classes from the least, or from the value used most, with those of any other value last. `dark` is for a dark base map. */
export function classesBy(by: ColorBy, dark = false): { label: string; color: string }[] {
  const { edges, values = [], numbers, more, ramp = DEFAULT_RAMP, reverse = false, colors = [] } = by
  const count = classCount(by)
  const own = numbers ? classColors(ramp, count, reverse, dark) ?? classColors(DEFAULT_RAMP, count, reverse, dark)! : ROUTE_COLORS.map(({ value }) => value)
  return [
    ...(edges ? labelsOf(edges) : values.map((value) => (value === 'true' ? 'Yes' : value === 'false' ? 'No' : value))).map((label, i) => ({ label, color: colors[i] ?? own[i]! })),
    ...(more ? [{ label: 'Other', color: noDataOn(dark) }] : []),
  ]
}
/** How finely the ends of classes are written: whole numbers unless they are close together, or are round ones between two of those. */
export function decimalsOf(edges: readonly number[]): number {
  const across = edges.at(-1)! - edges[0]!
  const round = edges.slice(1, -1).filter((end) => Number(end.toPrecision(3)) === end)
  return Math.max(across >= 20 ? 0 : across >= 2 ? 1 : 3, ...round.map(decimalsIn))
}
function labelsOf(edges: readonly number[]): string[] {
  const digits = { maximumFractionDigits: decimalsOf(edges) }
  return endLabels(edges.slice(1, -1), (value) => value.toLocaleString('en-US', digits))
}
