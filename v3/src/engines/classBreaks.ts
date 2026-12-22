// Class breaks and MapLibre color expressions for choropleth maps, and the range labels for their legends.
// Pure: the map layers that use these expressions live outside the engines.
// Port of the classification math in js/core/choropleth.js; test/classBreaks.test.ts checks it against the recorded values.

/** 'quantile' is the default for any other value; 'equal' splits the range into equal widths. */
export type ClassMethod = 'quantile' | 'equal'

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
export function computeClassBreaks(values: readonly number[] | null, method: ClassMethod, nClasses?: number): ClassBreaks {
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
