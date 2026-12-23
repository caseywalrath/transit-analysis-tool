// How a result is drawn: its classes, their colors, and the shapes in each. The map, the legend, the panel and exports all come here.
import { computeClassBreaks, formatBreakLabels } from '../engines/classBreaks.ts'
import { rampColors } from '../engines/palettes.ts'
import { figureOf, SHADED_BY } from '../engines/profile.ts'
import { amount, whole } from '../format.ts'
import type { AnalysisKind, LngLat, Parts, Result, ResultLook } from '../project/types.ts'

/** A color as it looks half transparent over another. */
export function blend(color: string, opacity: number, under: string): string {
  const [top, bottom] = [color, under].map((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)))
  return `#${top!.map((part, i) => Math.round(part * opacity + bottom![i]! * (1 - opacity)).toString(16).padStart(2, '0')).join('')}`
}

export interface ResultClass { label: string; color: string }
export interface ShownResult {
  /** What the classes are of, if the name of the result does not say. */
  unit: string
  classes: ResultClass[]
  /** `at` is the class, or null for one without a figure. */
  shapes: { key: string; at: number | null; parts: Parts }[]
  dots: { key: string; at: number | null; place: LngLat }[]
}

export const NO_DATA = '#b8bec8'
const DEFAULTS: Record<AnalysisKind, Required<Pick<ResultLook, 'ramp' | 'reverse' | 'opacity'>>> = {
  areaProfile: { ramp: 'gnbu', reverse: false, opacity: 0.65 },
  coverage: { ramp: 'teal', reverse: true, opacity: 0.55 },
  reach: { ramp: 'oranges', reverse: true, opacity: 0.55 },
  stops: { ramp: 'heat', reverse: false, opacity: 0.9 },
  cost: { ramp: 'gray', reverse: false, opacity: 1 },
}
/** Whether it has anything to show on the map. */
export const isDrawn = ({ kind }: Pick<Result, 'kind'>): boolean => kind !== 'cost'
export const resultLook = ({ kind, look }: Pick<Result, 'kind' | 'look'>) => ({ ...DEFAULTS[kind], ...look })
export function colorsOf(result: Pick<Result, 'kind' | 'look'>, count: number): string[] {
  const { ramp, reverse, colors = [] } = resultLook(result)
  const own = rampColors(ramp, count, reverse) ?? rampColors(DEFAULTS[result.kind].ramp, count, reverse)!
  return own.map((color, i) => colors[i] ?? color)
}

/** At most this many: more shades cannot be told apart on a map. */
const CLASSES = 5
/** Classes that hold about as many values each. */
function classesOf(values: readonly number[], text: (value: number) => string): { labels: string[]; classOf: (value: number | null | undefined) => number | null } {
  const { breaks, nEffective } = computeClassBreaks([...values], 'quantile', CLASSES)
  return {
    labels: nEffective ? formatBreakLabels(breaks, least(values), most(values), text) : [],
    classOf: (value) => (value == null ? null : breaks.filter((edge) => value > edge).length),
  }
}
const least = (values: readonly number[]) => values.reduce((a, b) => Math.min(a, b))
const most = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b))
interface DrawnResult { unit: string; labels: string[]; shapes?: ShownResult['shapes']; dots?: ShownResult['dots'] }
function drawnOf(result: Result): DrawnResult {
  switch (result.kind) {
    case 'coverage': {
      const { output, inputs } = result
      return { unit: '', labels: [`Every ${inputs.frequentMin} min or better`, 'Less often'], shapes: output ? [{ key: 'frequent', at: 0, parts: output.frequent }, { key: 'other', at: 1, parts: output.other }] : [] }
    }
    case 'reach': return {
      unit: result.inputs.transit ? 'On foot and transit' : 'Walking',
      labels: result.output?.times.map(({ minutes }) => `${minutes} min`) ?? [],
      shapes: result.output?.times.map(({ minutes, parts }, at) => ({ key: String(minutes), at, parts })) ?? [],
    }
    case 'areaProfile': {
      const shade = SHADED_BY[result.shade] ?? result.shade
      const figure = figureOf(result.shade)
      const areas = result.output?.areas ?? []
      const values = areas.flatMap(({ values: known }) => known[shade] ?? [])
      const { labels, classOf } = classesOf(values, (value) => amount(shade === result.shade ? figure.unit : 'density', value))
      return {
        unit: shade === result.shade ? figure.label : `${figure.label} per sq mi`, labels,
        shapes: areas.map(({ geoid, parts, values: known }) => ({ key: geoid, at: classOf(known[shade]), parts })),
      }
    }
    case 'stops': {
      const found = result.output?.stops ?? []
      const { labels, classOf } = classesOf(found.map(({ trips }) => trips), whole)
      return { unit: 'Trips per day', labels, dots: found.map(({ key, at, trips }) => ({ key, at: classOf(trips), place: at })) }
    }
    case 'cost': return { unit: '', labels: [] }
  }
}
const known = new WeakMap<Result, ShownResult>()
export function shownResult(result: Result): ShownResult {
  let shown = known.get(result)
  if (!shown) {
    const { unit, labels, shapes = [], dots = [] } = drawnOf(result)
    const colors = colorsOf(result, labels.length)
    known.set(result, shown = { unit, classes: labels.map((label, i) => ({ label, color: colors[i]! })), shapes: shapes.filter(({ parts }) => parts.length), dots })
  }
  return shown
}
