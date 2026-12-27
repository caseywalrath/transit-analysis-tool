// Class breaks and MapLibre color expressions for choropleth maps, and the range labels for their legends.
// Pure: the map layers that use these expressions live outside the engines.
// Port of the classification math in js/core/choropleth.js; test/classBreaks.test.ts checks it against the recorded values.

/** 'natural' keeps values that are close together in one class, 'quantile' puts as many in each, 'equal' makes each as wide, and
 * 'geometric' lets each end at the same multiple of the last, for values of which a few are far above the rest. */
export type ClassMethod = 'natural' | 'quantile' | 'equal' | 'geometric'

/** A MapLibre expression: a nested array whose first item names the operator. */
export type Expression = unknown[]

export interface ClassBreaks {
  /** Inner break values, one fewer than the classes actually produced. */
  breaks: number[]
  /** Number of classes after duplicate breaks are dropped. */
  nEffective: number
}

const DEFAULT_NO_DATA_COLOR = 'rgba(200,200,200,0.35)'

/**
 * Inner break values for a list of finite numbers. Class i covers breaks[i-1] < v <= breaks[i].
 * Duplicate breaks are dropped, so heavily tied data gives fewer classes. All-equal values give one class and
 * empty input gives none.
 */
export function computeClassBreaks(values: readonly number[] | null, method: Exclude<ClassMethod, 'natural' | 'geometric'>, nClasses?: number): ClassBreaks {
  const classes = nClasses || 5
  if (!values || !values.length) return { breaks: [], nEffective: 0 }

  const sorted = [...values].sort((a, b) => a - b)
  const at = (i: number): number => sorted[i] ?? 0
  const min = at(0)
  const max = at(sorted.length - 1)
  if (min === max) return { breaks: [], nEffective: 1 }

  const raw: number[] = []
  if (method === 'equal') {
    const step = (max - min) / classes
    for (let i = 1; i < classes; i++) raw.push(min + step * i)
  } else {
    // Linear interpolation between the two nearest ranks, the common R-7 convention.
    for (let i = 1; i < classes; i++) {
      const pos = (sorted.length - 1) * (i / classes)
      const lo = Math.floor(pos)
      const hi = Math.ceil(pos)
      raw.push(lo === hi ? at(lo) : at(lo) + (at(hi) - at(lo)) * (pos - lo))
    }
  }

  // Tied data repeats quantile breaks; a repeat would make an empty class.
  const breaks: number[] = []
  for (const v of raw) {
    const last = breaks.at(-1)
    if (last === undefined || v > last) breaks.push(v)
  }
  return { breaks, nEffective: breaks.length + 1 }
}

/**
 * A MapLibre step expression over breaks and colors (colors.length must be breaks.length + 1). A missing value
 * takes noDataColor rather than the first class.
 */
export function buildStepColorExpr(prop: string, breaks: readonly number[], colors: readonly string[], noDataColor?: string): Expression {
  const stepExpr: Expression = ['step', ['get', prop], colors[0]]
  for (const [i, b] of breaks.entries()) stepExpr.push(b, colors[i + 1])
  return ['case', ['==', ['typeof', ['get', prop]], 'number'], stepExpr, noDataColor || DEFAULT_NO_DATA_COLOR]
}

/**
 * A MapLibre linear gradient across colors, spaced evenly from min to max. MapLibre needs strictly ascending
 * stops, so a flat or missing range gets one solid color instead.
 */
export function buildInterpolateColorExpr(
  prop: string,
  min: number | null,
  max: number | null,
  colors: readonly string[],
  noDataColor?: string,
): Expression {
  const noData = noDataColor || DEFAULT_NO_DATA_COLOR
  const typeofGuard: Expression = ['==', ['typeof', ['get', prop]], 'number']
  if (min === null || max === null || !(max > min) || colors.length === 0) {
    const solid = colors[Math.floor((colors.length - 1) / 2)] ?? noData
    return ['case', typeofGuard, solid, noData]
  }
  const n = colors.length
  const interp: Expression = ['interpolate', ['linear'], ['get', prop]]
  for (let i = 0; i < n; i++) interp.push(min + (max - min) * (i / (n - 1)), colors[i])
  return ['case', typeofGuard, interp, noData]
}

/** More shades than this cannot be told apart at a glance. */
export const USUAL_CLASSES = 5

/** The different values in order, and how much a range of them differs within: the squared distances from its mean. */
function spreadOf(values: readonly number[]) {
  const uses = new Map<number, number>()
  for (const value of values) uses.set(value, (uses.get(value) ?? 0) + 1)
  const own = [...uses.keys()].sort((a, b) => a - b)
  // Around their middle, or large values close together would lose their differences.
  const middle = values.reduce((sum, value) => sum + value, 0) / (values.length || 1)
  const [count, sum, squares] = [[0], [0], [0]]
  for (const [i, value] of own.entries()) {
    const [times, off] = [uses.get(value)!, value - middle]
    count.push(count[i]! + times)
    sum.push(sum[i]! + times * off)
    squares.push(squares[i]! + times * off * off)
  }
  /** From one place up to, and without, another. */
  const within = (from: number, to: number) => Math.max(0, squares[to]! - squares[from]! - (sum[to]! - sum[from]!) ** 2 / (count[to]! - count[from]!))
  return { own, within }
}
type Spread = ReturnType<typeof spreadOf>

/** Where classes end so that values differ as little as possible within each: natural breaks as Jenks and Fisher have them, exactly. */
export function naturalBreaks(values: readonly number[], classes: number, { own, within }: Spread = spreadOf(values)): number[] {
  const count = Math.min(classes, own.length)
  if (count < 2) return []
  // The least for the first values in so many classes, and where the last of those begins. It never begins earlier with more values.
  let least = own.map((_, i) => within(0, i + 1))
  const begins: number[][] = []
  for (let made = 1; made < count; made++) {
    const [next, begin] = [new Array<number>(own.length).fill(Infinity), new Array<number>(own.length).fill(0)]
    const search = (from: number, to: number, low: number, high: number) => {
      if (from > to) return
      const at = (from + to) >> 1
      for (let i = Math.max(low, made); i <= Math.min(high, at); i++) {
        const sum = least[i - 1]! + within(i, at + 1)
        if (sum < next[at]!) [next[at], begin[at]] = [sum, i]
      }
      search(from, at - 1, low, begin[at]!)
      search(at + 1, to, begin[at]!, high)
    }
    search(made, own.length - 1, made, own.length - 1)
    least = next
    begins.push(begin)
  }
  const breaks: number[] = []
  let last = own.length - 1
  for (const begin of begins.toReversed()) {
    last = begin[last]! - 1
    breaks.unshift(own[last]!)
  }
  return breaks
}

/** The nearest of some leading figures at any size: with 1, 2 and 5 that is …10, 20, 50, 100… */
const nearest = (steps: readonly number[]) => (value: number): number => {
  if (!value) return 0
  const size = 10 ** Math.floor(Math.log10(Math.abs(value)))
  const near = [...steps, 10].map((step) => Number((step * size).toPrecision(12))).reduce((best, one) => (Math.abs(one - Math.abs(value)) < Math.abs(best - Math.abs(value)) ? one : best))
  return Math.sign(value) * near
}
const digits = (count: number) => (value: number): number => Number(value.toPrecision(count))
/** From the roundest to those that hardly change a value. */
const ROUNDINGS = [nearest([1, 2, 2.5, 5]), nearest([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8]), digits(2), digits(3)]
/** How much worse round numbers may tell values apart, out of all their differences. */
const ROUND_LOSS = 0.05

/** The first class ends above a fifth of the values, and the last begins below the twentieth that is highest. */
const [LOW_END, HIGH_END] = [0.2, 0.95]
function geometricBreaks(values: readonly number[], classes: number): number[] {
  const sorted = values.filter((value) => value > 0).sort((a, b) => a - b)
  const [low, high] = [LOW_END, HIGH_END].map((share) => sorted[Math.floor((sorted.length - 1) * share)] ?? 0) as [number, number]
  return Array.from({ length: classes - 1 }, (_, i) => low * (high / low) ** (i / (classes - 2)))
}

/** Where classes end, at numbers as round as the values allow. Fewer than were asked for when there are not that many values. */
export function breaksFor(values: readonly number[], method: ClassMethod, classes = USUAL_CLASSES): number[] {
  if (!values.length) return []
  const spread = spreadOf(values)
  const { own, within } = spread
  // Each its own class, whatever is between them.
  if (own.length <= classes) return own.slice(0, -1).map((one, i) => [3, 4, 5, 6].flatMap((count) => [one, (one + own[i + 1]!) / 2].map(digits(count))).find((end) => end >= one && end < own[i + 1]!) ?? one)
  const isRising = (breaks: readonly number[]) => breaks.every((one, i) => one >= own[0]! && one < own.at(-1)! && (!i || one > breaks[i - 1]!))
  if (method === 'geometric') {
    const breaks = geometricBreaks(values, classes)
    return ROUNDINGS.map((to) => breaks.map(to)).find(isRising) ?? breaksFor(values, 'natural', classes)
  }
  if (method !== 'natural') {
    // Nothing is over the highest value, which most can have.
    const breaks = computeClassBreaks(values, method, classes).breaks.filter((end) => end < own.at(-1)!)
    if (!breaks.length) return breaksFor(values, 'natural', classes)
    // More digits would claim to know them better than anyone does.
    const short = breaks.map(digits(3))
    return isRising(short) ? short : breaks
  }
  const breaks = naturalBreaks(values, classes, spread)
  /** The differences left within classes, or null when one is empty. */
  const leftIn = (tried: readonly number[]): number | null => {
    let [from, sum] = [0, 0]
    for (const end of [...tried, Infinity]) {
      let to = from
      while (to < own.length && own[to]! <= end) to++
      if (to === from) return null
      sum += within(from, to)
      from = to
    }
    return sum
  }
  const most = leftIn(breaks)! + ROUND_LOSS * within(0, own.length)
  const round = ROUNDINGS.map((to) => breaks.map(to)).find((tried) => { const left = isRising(tried) ? leftIn(tried) : null; return left !== null && left <= most })
  return round ?? breaks
}

/** How many decimals a number is written with, up to three. */
export const decimalsIn = (value: number): number => Math.min(3, String(value).split('.')[1]?.length ?? 0)
/** "Up to 10", "10–20", "Over 20". There is at least one end. */
export const endLabels = (breaks: readonly number[], text: (value: number) => string): string[] =>
  [`Up to ${text(breaks[0]!)}`, ...breaks.slice(1).map((end, i) => `${text(breaks[i]!)}–${text(end)}`), `Over ${text(breaks.at(-1)!)}`]
/** What is in each class: "Up to 10", "10–20", "Over 20". When each has only one value, that value, which may be written another way than an end. */
export function classLabels(breaks: readonly number[], values: readonly number[], text: (value: number) => string, valueText = text): string[] {
  const own = [...new Set(values)].sort((a, b) => a - b)
  if (!own.length) return []
  if (own.length === breaks.length + 1 && breaks.every((end, i) => own[i]! <= end && own[i + 1]! > end)) return own.map(valueText)
  if (!breaks.length) return [`${text(own[0]!)}–${text(own.at(-1)!)}`]
  return endLabels(breaks, text)
}

/** One label per class, lowest first, e.g. "1,204 – 2,410". A class with equal edges gets one value. */
export function formatBreakLabels(breaks: readonly number[], min: number, max: number, fmt?: (n: number) => string): string[] {
  const format = fmt ?? ((n: number) => String(n))
  const labels: string[] = []
  let lo = min
  for (const hi of [...breaks, max]) {
    labels.push(lo === hi ? format(lo) : `${format(lo)} – ${format(hi)}`)
    lo = hi
  }
  return labels
}
