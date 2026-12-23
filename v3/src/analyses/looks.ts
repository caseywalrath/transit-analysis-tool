// How a result is drawn: its classes, their colors, and the shapes in each. The map, the legend, the panel and exports all come here.
import { computeClassBreaks, formatBreakLabels } from '../engines/classBreaks.ts'
import { rampColors } from '../engines/palettes.ts'
import { figureOf, SHADED_BY } from '../engines/profile.ts'
import { amount } from '../format.ts'
import type { AnalysisKind, Parts, Result, ResultLook } from '../project/types.ts'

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
}

export const NO_DATA = '#b8bec8'
const DEFAULTS: Record<AnalysisKind, Required<Pick<ResultLook, 'ramp' | 'reverse' | 'opacity'>>> = {
  areaProfile: { ramp: 'gnbu', reverse: false, opacity: 0.65 },
  coverage: { ramp: 'teal', reverse: true, opacity: 0.55 },
  reach: { ramp: 'oranges', reverse: true, opacity: 0.55 },
}
export const resultLook = ({ kind, look }: Pick<Result, 'kind' | 'look'>) => ({ ...DEFAULTS[kind], ...look })
export function colorsOf(result: Pick<Result, 'kind' | 'look'>, count: number): string[] {
  const { ramp, reverse, colors = [] } = resultLook(result)
  const own = rampColors(ramp, count, reverse) ?? rampColors(DEFAULTS[result.kind].ramp, count, reverse)!
  return own.map((color, i) => colors[i] ?? color)
}

/** At most this many: more shades cannot be told apart on a map. */
const CLASSES = 5
/** `count` is how many classes there are, whatever has been worked out. */
function drawnOf(result: Result): { unit: string; labels: string[]; shapes: ShownResult['shapes'] } {
  switch (result.kind) {
    case 'coverage': {
      const { output, inputs } = result
      return { unit: '', labels: [`Every ${inputs.frequentMin} min or better`, 'Less often'], shapes: output ? [{ key: 'frequent', at: 0, parts: output.frequent }, { key: 'other', at: 1, parts: output.other }] : [] }
    }
    case 'reach': return {
      unit: 'Walking',
      labels: result.output?.times.map(({ minutes }) => `${minutes} min`) ?? [],
      shapes: result.output?.times.map(({ minutes, parts }, at) => ({ key: String(minutes), at, parts })) ?? [],
    }
    case 'areaProfile': {
      const shade = SHADED_BY[result.shade] ?? result.shade
      const figure = figureOf(result.shade)
      const areas = result.output?.areas ?? []
      const values = areas.flatMap(({ values: known }) => known[shade] ?? [])
      const { breaks, nEffective } = computeClassBreaks(values, 'quantile', CLASSES)
      const classOf = (value: number | null | undefined) => (value == null ? null : breaks.filter((edge) => value > edge).length)
      const labels = nEffective ? formatBreakLabels(breaks, Math.min(...values), Math.max(...values), (value) => amount(shade === result.shade ? figure.unit : 'density', value)) : []
      return {
        unit: shade === result.shade ? figure.label : `${figure.label} per sq mi`, labels,
        shapes: areas.map(({ geoid, parts, values: known }) => ({ key: geoid, at: classOf(known[shade]), parts })),
      }
    }
  }
}
const known = new WeakMap<Result, ShownResult>()
export function shownResult(result: Result): ShownResult {
  let shown = known.get(result)
  if (!shown) {
    const { unit, labels, shapes } = drawnOf(result)
    const colors = colorsOf(result, labels.length)
    known.set(result, shown = { unit, classes: labels.map((label, i) => ({ label, color: colors[i]! })), shapes: shapes.filter(({ parts }) => parts.length) })
  }
  return shown
}
