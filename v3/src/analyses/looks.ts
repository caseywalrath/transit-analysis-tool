// How a result is drawn: its classes, their colors, and the shapes in each. The map, the legend, the panel and exports all come here.
import { computeClassBreaks, formatBreakLabels } from '../engines/classBreaks.ts'
import { classOf as classOfEvery } from '../engines/frequency.ts'
import { ringOf } from '../engines/hexagons.ts'
import { rampColors } from '../engines/palettes.ts'
import { figureOf, SHADED_BY } from '../engines/profile.ts'
import { amount, whole } from '../format.ts'
import type { AnalysisKind, LngLat, Parts, Result, ResultLook } from '../project/types.ts'
import { CHANGED, classOfStreet, demandPairs, equityPairs, isCompared, nearLabels, timesPairs } from '../project/changes.ts'
import { HOW_OFTEN, shadeOf } from './shades.ts'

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
  lines: { key: string; at: number | null; paths: LngLat[][] }[]
}

export { NO_DATA } from '../project/colorBy.ts'
const DEFAULTS: Record<AnalysisKind, Required<Pick<ResultLook, 'ramp' | 'reverse' | 'opacity'>>> = {
  areaProfile: { ramp: 'gnbu', reverse: false, opacity: 0.65 },
  coverage: { ramp: 'teal', reverse: true, opacity: 0.6 },
  frequency: { ramp: 'teal', reverse: true, opacity: 1 },
  reach: { ramp: 'oranges', reverse: true, opacity: 0.55 },
  demand: { ramp: 'ylgnbu', reverse: false, opacity: 0.65 },
  routeScores: { ramp: 'heat', reverse: false, opacity: 1 },
  equity: { ramp: 'ylgnbu', reverse: false, opacity: 0.65 },
  times: { ramp: 'oranges', reverse: true, opacity: 0.6 },
  stops: { ramp: 'heat', reverse: false, opacity: 0.9 },
  cost: { ramp: 'gray', reverse: false, opacity: 1 },
  ridership: { ramp: 'gray', reverse: false, opacity: 1 },
}
/** A frequency has the same color wherever it shows. */
const EVERY = { ramp: 'teal', reverse: true, opacity: 0.65 }
/** Better is blue, worse is orange, and gray is the same. */
const CHANGE = { ramp: 'change', reverse: false, opacity: 0.65 }
type Looked = Pick<Result, 'kind' | 'output' | 'look'>
function usualLook(result: Pick<Looked, 'kind' | 'output'>) {
  const own = DEFAULTS[result.kind]
  if (isCompared(result)) return { ...CHANGE, ...(own.opacity === 1 && { opacity: 1 }) }
  return result.kind === 'demand' && (result as { shade?: string }).shade === 'supported' ? EVERY : own
}
/** Whether it has anything to show on the map. */
export const isDrawn = (result: Pick<Result, 'kind' | 'inputs'>): boolean => {
  const { kind, inputs } = result as Result
  return kind !== 'cost' && kind !== 'ridership' && !(kind === 'times' && inputs.measure === 'between')
}
/** Whether it colors a whole area, so that another one over it would mix with it. */
export const isFilled = (result: Pick<Result, 'kind' | 'inputs'>): boolean => isDrawn(result) && ['areaProfile', 'demand', 'equity', 'times'].includes(result.kind)
/** Whether each of its shapes is a row of its table, so that they can be chosen one by one. */
export const hasRows = ({ kind }: Pick<Result, 'kind'>): boolean => kind === 'demand' || kind === 'equity' || kind === 'routeScores' || kind === 'times' || kind === 'frequency' || kind === 'stops'
export const resultLook = (result: Looked) => ({ ...usualLook(result), ...result.look })
export function colorsOf(result: Looked, count: number): string[] {
  const { ramp, reverse, colors = [] } = resultLook(result)
  // No place supports more than every 15 minutes, so the color of the best class is not in it.
  const all = usualLook(result) === EVERY ? HOW_OFTEN.length : count
  const own = (rampColors(ramp, all, reverse) ?? rampColors(usualLook(result).ramp, all, reverse)!).slice(...(reverse ? [all - count] : [0, count]))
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
/** More would claim to know them better than anyone does. */
const threeDigits = (value: number) => whole(Number(value.toPrecision(3)))
/** Minutes, up to and including each. */
const TIMES = [15, 30, 45, 60]
interface DrawnResult extends Partial<Pick<ShownResult, 'shapes' | 'dots' | 'lines'>> { unit: string; labels: string[] }
/** What changed between two networks. */
function changedOf(result: Result): DrawnResult | null {
  switch (result.kind) {
    case 'coverage': return { unit: '', labels: CHANGED.coverage, shapes: result.output!.parts.map((parts, at) => ({ key: String(at), at, parts })) }
    case 'reach': return { unit: '', labels: CHANGED.reach, shapes: result.output!.changed!.map(({ parts }, at) => ({ key: String(at), at, parts })) }
    case 'frequency': return { unit: '', labels: CHANGED.frequency, lines: result.output!.streets.map((street, i) => ({ key: String(i), at: classOfStreet(street), paths: street.paths })) }
    case 'demand': return { unit: '', labels: nearLabels(!!result.inputs.without?.under), shapes: demandPairs(result.output!).map(({ id, at }) => ({ key: String(id), at, parts: [[ringOf(result.output!.grid, id)]] })) }
    case 'times': {
      const { measure, minutes } = result.inputs
      return measure === 'between' ? null : { unit: measure === 'jobs' ? `Jobs within ${minutes} min` : '', labels: CHANGED[measure === 'jobs' ? 'jobs' : 'minutes'], shapes: timesPairs(result.output!, measure).map(({ id, at }) => ({ key: String(id), at, parts: [[ringOf(result.output!.grid, id)]] })) }
    }
    case 'equity': return { unit: 'Trips per week', labels: CHANGED.jobs, shapes: equityPairs(result.output!).map(({ id, at }) => ({ key: String(id), at, parts: [[ringOf(result.output!.grid, id)]] })) }
    default: return null
  }
}
function drawnOf(result: Result): DrawnResult {
  const changed = isCompared(result) ? changedOf(result) : null
  if (changed) return changed
  switch (result.kind) {
    case 'coverage': return { unit: '', labels: HOW_OFTEN, shapes: result.output?.parts.map((parts, at) => ({ key: String(at), at, parts })) ?? [] }
    case 'frequency': return { unit: '', labels: HOW_OFTEN, lines: result.output?.streets.map(({ every, paths }, i) => ({ key: String(i), at: classOfEvery(every ?? Infinity), paths })) ?? [] }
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
    case 'demand': {
      const { unit, labels, classOf } = shadeOf(result.shade)
      const { grid, hexagons } = result.output ?? { grid: [0, 0] as LngLat, hexagons: [] }
      return { unit, labels, shapes: hexagons.map((one) => ({ key: String(one.id), at: classOf(one), parts: [[ringOf(grid, one.id)]] })) }
    }
    case 'equity': {
      const { grid, hexagons } = result.output ?? { grid: [0, 0] as LngLat, hexagons: [] }
      const { labels, classOf } = classesOf(hexagons.map(({ trips }) => trips), threeDigits)
      return { unit: 'Trips per week', labels, shapes: hexagons.map(({ id, trips }) => ({ key: String(id), at: classOf(trips), parts: [[ringOf(grid, id)]] })) }
    }
    case 'routeScores': {
      const routes = result.output?.routes ?? []
      const { labels, classOf } = classesOf(routes.flatMap(({ score }) => score ?? []), threeDigits)
      return { unit: 'Score', labels, lines: routes.map(({ key, score, paths }) => ({ key, at: classOf(score), paths })) }
    }
    case 'times': {
      const { measure, minutes } = result.inputs
      if (measure === 'between') return { unit: '', labels: [] }
      const { grid, hexagons } = result.output ?? { grid: [0, 0] as LngLat, hexagons: [] }
      // The shortest times and the most jobs come first, and both are the darkest.
      const jobs = classesOf(hexagons.flatMap(({ value }) => value ?? []), threeDigits)
      const classOf = (value: number | null) => (measure === 'jobs' ? value === null ? null : jobs.labels.length - 1 - jobs.classOf(value)! : value === null ? TIMES.length : TIMES.filter((edge) => value > edge).length)
      return {
        unit: measure === 'jobs' ? `Jobs within ${minutes} min` : 'Minutes', labels: measure === 'jobs' ? jobs.labels.toReversed() : [`Up to ${TIMES[0]}`, ...TIMES.slice(1).map((edge, i) => `${TIMES[i]! + 1}–${edge}`), `Over ${TIMES.at(-1)}`],
        shapes: hexagons.map(({ id, value }) => ({ key: String(id), at: classOf(value), parts: [[ringOf(grid, id)]] })),
      }
    }
    case 'cost': case 'ridership': return { unit: '', labels: [] }
  }
}
const known = new WeakMap<Result, ShownResult>()
export function shownResult(result: Result): ShownResult {
  let shown = known.get(result)
  if (!shown) {
    const { unit, labels, shapes = [], dots = [], lines = [] } = drawnOf(result)
    const colors = colorsOf(result, labels.length)
    known.set(result, shown = { unit, classes: labels.map((label, i) => ({ label, color: colors[i]! })), shapes: shapes.filter(({ parts }) => parts.length), dots, lines })
  }
  return shown
}
