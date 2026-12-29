// How a result is drawn: its classes, their colors, and the shapes in each. The map, the legend, the panel and exports all come here.
import { breaksFor, classLabels, decimalsIn } from '../engines/classBreaks.ts'
import { bestIsFirst, levelsOf } from '../project/serviceLevels.ts'
import { partsOfZone } from '../project/geography.ts'
import { RATINGS } from '../engines/demand.ts'
import { classColors } from '../engines/palettes.ts'
import { jobsText } from '../engines/flows.ts'
import { changeClass, changeSteps, differenceOf } from '../engines/overTime.ts'
import { figureOf, SHADED_BY, type Unit } from '../engines/profile.ts'
import { amount, DAY_NAMES, exactly } from '../format.ts'
import type { AnalysisKind, AreaProfileResult, DemandResult, EquityResult, FlowsResult, LngLat, OverTime, Parts, Result, ResultLook, RouteReach, ServiceMeasure, StopFigures, StopsResult, Times, TimesResult } from '../project/types.ts'
import { asAnswered } from '../project/asAnswered.ts'
import { CHANGED, demandPairs, equityPairs, isCompared, nearLabels, timesPairs } from '../project/changes.ts'
import { hasAreas, tripsShown } from '../project/journeys.ts'
import { gainedIn, isConnections, linesBy, linesOf, lostIn, mappedFlows, pairName, payOf, sharesSaid, sideOf, widthOf, type LinesShown, type PairShown, type Sized } from '../project/flows.ts'
import { averageShare, isShownFor } from '../project/equity.ts'
import { dayShown, mappedMicrotransit } from '../project/microtransit.ts'
import { figureShown, isWorked, mappedAs, mappedName, overOf, partsOfHexagon, periodsShown, shownText, valueIn, type PeriodsShown } from '../project/overTime.ts'
import { mappedParatransit, whoLabel } from '../project/paratransit.ts'
import { reachOf, segmentsIn } from '../project/reached.ts'
import { NO_TRANSFER, transferDots, WAIT_CLASSES } from '../project/transfers.ts'
import { travelLabel } from '../project/travelshed.ts'
import { RATED, shadeOf } from './shades.ts'
import { spacingLabels, spacingOf, TRANSFERS, transfersOf } from './stopShades.ts'

/** A color as it looks half transparent over another. */
export function blend(color: string, opacity: number, under: string): string {
  const [top, bottom] = [color, under].map((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)))
  return `#${top!.map((part, i) => Math.round(part * opacity + bottom![i]! * (1 - opacity)).toString(16).padStart(2, '0')).join('')}`
}

/** How much of its opacity the peak extent of an ADA service area keeps under what is in service. */
export const FAINT = 0.3
/** An edge that stands out from the color inside it. */
export const edgeOf = (color: string, dark: boolean): string => blend(dark ? '#ffffff' : '#000000', 0.4, color)

export interface ResultClass { label: string; color: string }
export interface ShownResult {
  /** What the classes are of, if the name of the result does not say. */
  unit: string
  classes: ResultClass[]
  /** Where they end, from the least, when that can be changed. */
  breaks: { ends: number[]; decimals: number; unit: string } | null
  /** `at` is the class, or null for one without a figure. */
  /** `row` is that of its table, since a shape without anything to draw is left out. */
  shapes: { key: string; at: number | null; parts: Parts; row: number }[]
  /** `share` is how large it is, from 0 to 1, where the result says. Null is a mark of the usual size. */
  dots: { key: string; at: number | null; place: LngLat; share?: number | null }[]
  /** `width` is from 0 to 1, for those that stand for an amount. They also have a direction. */
  /** `ends` are the places it is between, and `shape` is its place among the shapes, when that is not its place here. */
  lines: { key: string; at: number | null; paths: LngLat[][]; width?: number; shape?: number; ends?: string[]; /** Of the largest, on the map beside them. */ amount?: string; /** While one is chosen or pointed at. */ said?: string }[]
  /** What such lines are between. */
  places: { key: string; name: string; at: LngLat; shape: number }[]
  /** How many of the last classes are lines over a map with classes of its own. */
  marks: number
}

export { noDataOn } from '../project/colorBy.ts'
const DEFAULTS: Record<AnalysisKind, Required<Pick<ResultLook, 'ramp' | 'reverse' | 'opacity'>> & Pick<ResultLook, 'method'>> = {
  adaArea: { ramp: 'magenta', reverse: false, opacity: 0.5 },
  paratransit: { ramp: 'magenta', reverse: false, opacity: 0.65 },
  microtransit: { ramp: 'gold', reverse: false, opacity: 0.65 },
  commingling: { ramp: 'gold', reverse: false, opacity: 0.65 },
  areaProfile: { ramp: 'blues', reverse: false, opacity: 0.65 },
  coverage: { ramp: 'teal', reverse: true, opacity: 0.6 },
  frequency: { ramp: 'cyan', reverse: true, opacity: 1 },
  reach: { ramp: 'oranges', reverse: true, opacity: 0.55 },
  // A few downtown tracts have a hundred times the jobs of the others.
  flows: { ramp: 'olive', reverse: false, opacity: 0.65, method: 'geometric' },
  demand: { ramp: 'greens', reverse: false, opacity: 0.65 },
  routeReach: { ramp: 'indigo', reverse: false, opacity: 1 },
  equity: { ramp: 'purples', reverse: false, opacity: 0.65 },
  times: { ramp: 'slate', reverse: true, opacity: 0.6 },
  stops: { ramp: 'burgundy', reverse: false, opacity: 0.9 },
  cost: { ramp: 'gray', reverse: false, opacity: 1 },
  ridership: { ramp: 'gray', reverse: false, opacity: 1 },
}
/** The highest rating stands out the most: darkest on a light base map, lightest on a dark one. */
const EVERY = { ramp: 'greens', reverse: true, opacity: 0.65 }
const EVERY_LINE = { ...EVERY, opacity: 1 }
const isRated = (result: Pick<Looked, 'kind' | 'output'>): boolean => ([EVERY, EVERY_LINE] as object[]).includes(usualLook(result))
/** The colors of the ratings, out of 17 along a ramp. */
const RATED_AT = [0, 5, 12, 16]
/** Lines between places. The fewer commutes have a trip, the more they stand out. */
const CONNECTED = { ramp: 'olive', reverse: true, opacity: 0.85 }
/** Lines of all commutes, which stand out from the colors of a map under them. */
const COMMUTES = { ramp: 'indigo', reverse: false, opacity: 0.85 }
/** The darkest on a light base map, and the lightest on a dark one. */
export const markColor = (dark: boolean): string => classColors(COMMUTES.ramp, 5, false, dark)!.at(-1)!
/** Better is blue, worse is orange, and gray is the same. */
const CHANGE = { ramp: 'change', reverse: false, opacity: 0.65 }
type Looked = Pick<Result, 'kind' | 'output' | 'look'>
const isArrows = ({ kind, output }: Pick<Looked, 'kind' | 'output'>): boolean => kind === 'times' && !!(output as Partial<Times> | null)?.pairs?.length
function usualLook(result: Pick<Looked, 'kind' | 'output'>) {
  const own = DEFAULTS[result.kind]
  if (result.kind === 'flows' && isConnections(result.output as FlowsResult['output'])) {
    const by = linesBy(linesOf(result as FlowsResult)!)
    return by === 'share' ? CONNECTED : by === 'all' ? COMMUTES : { ...CHANGE, ...(by === 'way' && { opacity: CONNECTED.opacity }) }
  }
  // Arrows between places stand out from what is under them.
  if (isArrows(result)) return { ...(isCompared(result) ? CHANGE : own), opacity: CONNECTED.opacity }
  if (isCompared(result)) return { ...CHANGE, ...(own.opacity === 1 && { opacity: 1 }) }
  if (result.kind === 'coverage' || result.kind === 'frequency') return { ...own, reverse: bestIsFirst(result.output as ServiceMeasure | null) }
  if (result.kind === 'routeReach' && segmentsIn(result.output as RouteReach | null)) return EVERY_LINE
  return result.kind === 'demand' && (result as { shade?: string }).shade === 'supported' ? EVERY : own
}
/** Colors its map by another of its figures. Where classes of the last one ended means nothing for this one. */
export function shadeBy(result: AreaProfileResult | DemandResult | StopsResult, shade: string): void {
  if (result.kind !== 'stops') result.shade = shade
  else if (shade === 'spacing' || shade === 'transfers') result.shade = shade
  else delete result.shade
  forgetBreaks(result)
}
/** Classes that someone typed for other figures. */
export function forgetBreaks(result: Result): void {
  if (result.look?.method !== 'manual') return
  const { method, breaks, ...look } = result.look
  if (Object.keys(look).length) result.look = look
  else delete result.look
}
/** Whether it has anything to show on the map. */
export const isDrawn = (result: Pick<Result, 'kind' | 'inputs'>): boolean => {
  const { kind } = result
  return kind !== 'cost' && kind !== 'ridership' && kind !== 'commingling'
}
/** Whether it colors a whole area, so that another one over it would mix with it. */
export const isFilled = (result: Pick<Result, 'kind' | 'inputs'>): boolean => isDrawn(result) && !(result.kind === 'flows' && (result.inputs as FlowsResult['inputs']).show === 'connections') && !(result.kind === 'times' && asAnswered(result as TimesResult).inputs.measure === 'between') && ['adaArea', 'paratransit', 'microtransit', 'flows', 'areaProfile', 'demand', 'equity', 'times'].includes(result.kind)
/** Whether each of its shapes is a row of its table, so that they can be chosen one by one. */
export const hasRows = ({ kind }: Pick<Result, 'kind'>): boolean => kind === 'demand' || kind === 'paratransit' || kind === 'microtransit' || kind === 'flows' || kind === 'equity' || kind === 'routeReach' || kind === 'times' || kind === 'frequency' || kind === 'stops'
export const resultLook = (result: Looked) => (isBetweenPeriods(result) ? { ...CHANGE, opacity: result.look?.opacity ?? CHANGE.opacity } : { ...usualLook(result), ...result.look })
/** Whether its map is of the change between two periods. Its colors then have a meaning of their own, and the palette someone chose is for the levels. */
export function isBetweenPeriods(result: Looked): boolean {
  const own = result as AreaProfileResult
  const over = result.kind === 'areaProfile' && overOf(own)
  return !!over && !!periodsShown(own, over)?.isChange
}
const UNSEEN = 2
/** `dark` is for a dark base map. A color that someone chose is the same on both. */
export function colorsOf(result: Looked, count: number, dark = false): string[] {
  const { ramp, reverse, colors = [] } = resultLook(result)
  // An arrow in the last colors, which are close to the map's own, could not be seen.
  if (isArrows(result) && reverse) return (classColors(ramp, count + UNSEEN, reverse, dark) ?? classColors(DEFAULTS.times.ramp, count + UNSEEN, reverse, dark)!).slice(0, count).map((color, i) => colors[i] ?? color)
  const inRamp = (some: number) => classColors(ramp, some, reverse, dark) ?? classColors(usualLook(result).ramp, some, reverse, dark)!
  // Service every half hour or better stands apart from less of it, so the colors between the two are farther apart.
  const own = isRated(result) ? inRamp(17).filter((_, i) => RATED_AT.includes(i)) : inRamp(count)
  return own.map((color, i) => colors[i] ?? color)
}

interface Classes extends Pick<ShownResult, 'breaks'> { labels: string[]; classOf: (value: number | null | undefined) => number | null }
/** Of values that say nothing by themselves about where a class should end. */
function classesOf(result: Result, values: readonly number[], unit: Unit = 'count'): Classes {
  const { method = 'natural', count, breaks: typed = [] } = resultLook(result)
  const ends = method === 'manual' ? typed : breaksFor(values, method, count)
  return {
    labels: classLabels(ends, values, (value) => exactly(unit, value), (value) => amount(unit, value)),
    classOf: (value) => (value == null ? null : ends.filter((end) => value > end).length),
    breaks: { ends, decimals: Math.max(unit === 'percent' ? 1 : 0, ...ends.map(decimalsIn)), unit: unit === 'percent' ? '%' : '' },
  }
}
/** Classes hold for every period, and so are the same wherever the timeline is. */
const levels = new WeakMap<OverTime, { of: string; found: Classes }>()
function levelsOver(result: AreaProfileResult, over: OverTime, id: string, { all }: PeriodsShown): Classes {
  const of = JSON.stringify([id, result.look])
  const known = levels.get(over)
  if (known?.of === of) return known.found
  const values = over.hexagons.flatMap((hexagon) => all.flatMap((period) => valueIn(over, hexagon, id, period).value ?? []))
  const found = classesOf(result, values, mappedAs(id) === id ? figureOf(id).unit : 'density')
  levels.set(over, { of, found })
  return found
}
/** From the largest rise to the largest fall, for a change of percentages in points of them. */
function changeLabels(unit: Unit, { large, little }: { large: number; little: number }, isExact: boolean): string[] {
  const text = (value: number) => (unit === 'percent' ? `${exactly('count', value)} pts` : exactly(unit, value))
  const both = (sign: string) => [`${sign}${text(large)} or more`, `${sign}${exactly(unit === 'percent' ? 'count' : unit, little)} to ${sign}${text(large)}`]
  return [...both('+'), isExact ? 'Little change' : 'Little or unclear change', ...both('−').toReversed()]
}
function drawnOver(result: AreaProfileResult, over: OverTime): DrawnResult {
  const id = figureShown(result.shade)
  const shown = periodsShown(result, over)
  const name = mappedName(id)
  if (!shown) return { unit: name, labels: [] }
  const unit = `${name}, ${shown.isChange ? 'change ' : ''}${shownText(shown)}`
  const [from, to] = [shown.all[shown.from]!, shown.all[shown.to]!]
  if (!shown.isChange) {
    const { classOf, ...classes } = levelsOver(result, over, id, shown)
    return { unit, ...classes, shapes: over.hexagons.map((hexagon) => ({ key: String(hexagon.id), at: classOf(valueIn(over, hexagon, id, to).value), parts: partsOfHexagon(over, hexagon) })) }
  }
  const isExact = isWorked(id)
  const differences = (before: typeof from, after: typeof to) => over.hexagons.map((hexagon) => differenceOf(valueIn(over, hexagon, id, before), valueIn(over, hexagon, id, after), isExact))
  // The change over all periods says what is large, whichever two are compared.
  const steps = changeSteps(differences(shown.all[0]!, shown.all.at(-1)!).flatMap((one) => (one && one.isClear !== false && one.change ? [one.change] : [])))
  const own = differences(from, to)
  return {
    unit, labels: changeLabels(mappedAs(id) === id ? figureOf(id).unit : 'density', steps, isExact),
    shapes: over.hexagons.map((hexagon, i) => ({ key: String(hexagon.id), at: own[i] ? changeClass(own[i], steps) : null, parts: partsOfHexagon(over, hexagon) })),
  }
}
/** Percent of the commutes between two places that have a trip, up to each. */
const CONNECTED_TO = [10, 25, 50]
/** What the width of a line says. */
const SIZED: Record<Sized, string> = { all: 'workers', without: 'workers without a trip', with: 'workers with a trip', change: 'the change' }
/** What lines over another map are. */
const LINES: Record<Sized, string> = { all: 'All commutes', without: 'Commutes without a trip', with: 'Commutes with a trip', change: '' }
/** More of them would lie over each other. */
const LABELED = 5
/** How many workers an arrow stands for, and with all commutes also what part of those who live where it starts. */
const amountOf = (pair: PairShown, sized: Sized) => (sized === 'all' && pair.share ? `${jobsText(pair.all)} (${pair.share})` : jobsText(widthOf(pair, sized)))
/** Each pair is a row of a table, also one without a line. */
function linesBetween({ pairs, sized, first }: LinesShown, classOf: (pair: PairShown) => number): Pick<ShownResult, 'lines' | 'places'> {
  const drawn = pairs.filter(({ path }) => path)
  const labeled = new Set(drawn.slice(0, LABELED))
  const most = Math.max(...drawn.map((pair) => widthOf(pair, sized)))
  // A place in a map of areas stands for its line, and one between cities for itself, after all pairs.
  const areas = [...new Set(pairs.flatMap(({ from, to }) => [from, to]))]
  return {
    lines: pairs.map((pair, i) => ({ key: `${pair.from.id} ${pair.to.id}`, at: classOf(pair), paths: pair.path ? [pair.path] : [], width: widthOf(pair, sized) / most, shape: first + i, ends: [pair.from.id, pair.to.id],
      ...(labeled.has(pair) && { amount: amountOf(pair, sized) }), ...(pair.path && { said: [pairName(pair), `${jobsText(pair.all)} workers`, sharesSaid(pair)].filter(Boolean).join('\n') }),
    })),
    places: [...new Set(drawn.flatMap(({ from, to }) => [to, from]))].map((one) => ({ key: one.id, name: one.name, at: one.at, shape: first + pairs.length + areas.indexOf(one) })),
  }
}
/** Which place of Connections a shape is, if it is not a pair. */
export function placeAt(lines: LinesShown, shape: number): PairShown['from'] | undefined {
  return [...new Set(lines.pairs.flatMap(({ from, to }) => [from, to]))][shape - lines.first - lines.pairs.length]
}
/** Minutes, up to and including each. */
const TIMES = [15, 30, 45, 60]
const TIME_LABELS = [`Up to ${TIMES[0]}`, ...TIMES.slice(1).map((edge, i) => `${TIMES[i]! + 1}–${edge}`), `Over ${TIMES.at(-1)}`]
/** As the whole minutes that people read. */
const classOfTime = (value: number | null) => (value === null ? TIMES.length : TIMES.filter((edge) => Math.round(value) > edge).length)
/** Trips between places say how long they take, and not how many people make them, so that all arrows are as wide. */
const ARROW_WIDTH = 0.3
function arrowsOf(output: Times): ShownResult['lines'] {
  const trips = tripsShown(output)
  const few = trips.filter(({ path }) => path).length <= LABELED_TIMES
  const text = (minutes: number | null | undefined) => (minutes == null ? 'No trip' : `${Math.round(minutes)} min`)
  return trips.map(({ pair, before, at, path }, i) => {
    const label = before ? `${text(before.minutes)} to ${text(pair.minutes)}` : text(pair.minutes)
    return {
      key: `${pair.from} ${pair.to}`, at: output.before ? at : classOfTime(pair.minutes), paths: path ? [path] : [], width: ARROW_WIDTH, shape: i, ends: [pair.from, pair.to],
      ...(path && { said: pair.spread ? `${label}\n${Math.round(pair.spread.shortest)} to ${Math.round(pair.spread.longest)} min` : label, ...(few && !output.before && { amount: text(pair.minutes) }) }),
    }
  })
}
/** With more of them, the texts would lie over each other. */
const LABELED_TIMES = 12
interface DrawnResult extends Partial<Pick<ShownResult, 'dots' | 'lines' | 'places' | 'breaks'>> { unit: string; labels: string[]; marks?: string[]; shapes?: Omit<ShownResult['shapes'][number], 'row'>[] }
const equityUnit = ({ only, output }: EquityResult): string => `Trips per week${only && output ? `, at least ${exactly('percent', averageShare(output, only) * 100)} ${only === 'minority' ? 'minority' : 'low-income'}` : ''}`
/** What changed between two networks. */
function changedOf(result: Result): DrawnResult | null {
  switch (result.kind) {
    case 'adaArea': return { unit: '', labels: CHANGED.adaArea, shapes: result.output!.changed!.map(({ parts }, at) => ({ key: String(at), at, parts })) }
    case 'coverage': { const { measure, nearChanges } = levelsOf(result); return { unit: result.output!.metric ? measure : '', labels: nearChanges, shapes: result.output!.parts.map((parts, at) => ({ key: String(at), at, parts })) } }
    case 'reach': return { unit: '', labels: CHANGED.reach, shapes: result.output!.changed!.map(({ parts }, at) => ({ key: String(at), at, parts })) }
    case 'frequency': {
      const { measure, heading, changes, change } = levelsOf(result)
      return { unit: !result.output?.metric ? '' : result.output.metric === 'span' ? measure : heading, labels: changes, lines: result.output!.streets.map((street, i) => ({ key: String(i), at: change(street), paths: street.paths })) }
    }
    case 'demand': return { unit: '', labels: nearLabels(!!result.inputs.without?.under), shapes: demandPairs(result.output!).map(({ id, at }) => ({ key: String(id), at, parts: partsOfZone(result.output!, id) })) }
    case 'times': {
      const { measure, minutes } = result.inputs
      return measure === 'between' ? { unit: 'Median trip', labels: CHANGED.minutes, lines: arrowsOf(result.output!) } : { unit: measure === 'jobs' ? `Jobs within ${minutes} min` : '', labels: CHANGED[measure === 'jobs' ? 'jobs' : 'minutes'], shapes: timesPairs(result.output!, measure).map(({ id, at }) => ({ key: String(id), at, parts: partsOfZone(result.output!, id) })) }
    }
    case 'flows': {
      const lines = linesOf(result)
      return lines?.sized !== 'change' ? null : { unit: 'Change in commutes with a trip', labels: CHANGED.connections, ...linesBetween(lines, ({ changed }) => (gainedIn(changed) >= lostIn(changed) ? 0 : 1)) }
    }
    case 'equity': {
      const isShown = isShownFor(result.output!, result.only)
      return { unit: equityUnit(result), labels: CHANGED.jobs, shapes: equityPairs(result.output!).map((one) => ({ key: String(one.id), at: one.at, parts: isShown(one) ? partsOfZone(result.output!, one.id) : [] })) }
    }
    default: return null
  }
}
function drawnOf(result: Result): DrawnResult {
  const changed = isCompared(result) ? changedOf(result) : null
  if (changed) return changed
  switch (result.kind) {
    case 'adaArea': {
      const { parts, gaps } = result.output ?? { parts: [], gaps: [] }
      // The gaps are drawn over the area that they are part of.
      return { unit: '', labels: [result.inputs.basis === 'all' ? 'All service hours' : 'Peak extent', ...(gaps.length ? ['Filled gaps'] : [])], shapes: [{ key: '0', at: 0, parts }, { key: '1', at: 1, parts: gaps }] }
    }
    case 'coverage': { const { measure, labels, best } = levelsOf(result); return { unit: result.output?.metric ? measure : '', labels, shapes: result.output?.parts.map((parts, i) => ({ key: String(i), at: best[i]!, parts })) ?? [] } }
    case 'frequency': {
      const { measure, heading, labels, at } = levelsOf(result)
      return { unit: !result.output?.metric ? '' : result.output.metric === 'span' ? measure : heading, labels, lines: result.output?.streets.map((street, i) => ({ key: String(i), at: at(street), paths: street.paths })) ?? [] }
    }
    case 'reach': return {
      unit: result.inputs.transit ? travelLabel(result.inputs) : 'Walking',
      labels: result.output?.times.map(({ minutes }) => `${minutes} min`) ?? [],
      shapes: result.output?.times.map(({ minutes, parts }, at) => ({ key: String(minutes), at, parts })) ?? [],
    }
    case 'areaProfile': {
      const over = overOf(result)
      if (over) return drawnOver(result, over)
      const shade = SHADED_BY[result.shade] ?? result.shade
      const figure = figureOf(result.shade)
      const areas = result.output?.areas ?? []
      const values = areas.flatMap(({ values: known }) => known[shade] ?? [])
      const { classOf, ...classes } = classesOf(result, values, shade === result.shade ? figure.unit : 'density')
      return {
        unit: shade === result.shade ? figure.label : `${figure.label} per sq mi`, ...classes,
        shapes: areas.map(({ geoid, parts, values: known }) => ({ key: geoid, at: classOf(known[shade]), parts })),
      }
    }
    case 'stops': {
      if (result.output?.transfers) return { unit: 'Median wait, sized by trips', labels: [...WAIT_CLASSES, NO_TRANSFER], dots: transferDots(result.output.transfers) }
      const found = result.output?.stops ?? []
      const dotsBy = (classOf: (stop: StopFigures) => number | null) => found.map((stop) => ({ key: stop.key, at: classOf(stop), place: stop.at }))
      if (result.shade === 'spacing') return { unit: 'Next stop', labels: spacingLabels(result.inputs), dots: dotsBy(({ next }) => spacingOf(next, result.inputs)) }
      if (result.shade === 'transfers') return { unit: 'Transfer routes nearby', labels: TRANSFERS.map(({ label }) => label), dots: dotsBy(({ transfers }) => transfersOf(transfers)) }
      const { classOf, ...classes } = classesOf(result, found.map(({ trips }) => trips))
      return { unit: 'Trips per day', ...classes, dots: found.map(({ key, at, trips }) => ({ key, at: classOf(trips), place: at })) }
    }
    case 'demand': {
      const { unit, labels, classOf } = shadeOf(result.shade)
      const hexagons = result.output?.hexagons ?? []
      return { unit, labels, shapes: hexagons.map((one) => ({ key: String(one.id), at: classOf(one), parts: partsOfZone(result.output!, one.id) })) }
    }
    case 'paratransit': {
      const found = mappedParatransit(result)
      const { classOf, ...classes } = classesOf(result, found.map(({ perSqMi }) => perSqMi))
      const unit = result.shows === 'cost' && result.estimate ? 'Paratransit trips per year' : whoLabel(result)
      return { unit: `${unit} per sq mi`, ...classes, shapes: found.map(({ id, parts, perSqMi }) => ({ key: String(id), at: classOf(perSqMi), parts })) }
    }
    case 'microtransit': {
      const found = mappedMicrotransit(result)
      const { classOf, ...classes } = classesOf(result, found.map(({ perSqMi }) => perSqMi))
      return { unit: `${DAY_NAMES[dayShown(result.output ?? { zones: [] })]} trips per sq mi`, ...classes, shapes: found.map(({ id, parts, perSqMi }) => ({ key: String(id), at: classOf(perSqMi), parts })) }
    }
    case 'flows': {
      const lines = linesOf(result)
      if (isConnections(result.output)) {
        const { sized, city } = lines!
        const by = linesBy(lines!)
        if (by === 'all') return { unit: `Commutes, sized by ${SIZED.all}`, labels: [LINES.all], ...linesBetween(lines!, () => 0) }
        if (by === 'way') return { unit: `Commutes, sized by ${SIZED[sized]}`, labels: [`From ${city!.name}`, `To ${city!.name}`], ...linesBetween(lines!, ({ from }) => (from === city ? 0 : 1)) }
        const [first, ...ends] = CONNECTED_TO as [number, ...number[]]
        const trip = `With a trip in ${result.output.minutes} min`
        return {
          unit: `${trip}, sized by ${SIZED[sized]}`, labels: [`Under ${first}%`, ...ends.map((end, i) => `${CONNECTED_TO[i]}–${end}%`), `Over ${CONNECTED_TO.at(-1)}%`],
          ...linesBetween(lines!, ({ connected, all }) => CONNECTED_TO.filter((end) => (100 * connected) / all >= end).length),
        }
      }
      const found = mappedFlows(result)
      const { classOf, ...classes } = classesOf(result, found.map(({ perSqMi }) => perSqMi))
      const paid = payOf(result) === 'low' ? ' paid up to $1,250 a month' : ''
      const over = lines && linesBetween(lines, () => classes.labels.length)
      return {
        unit: `${sideOf(result) === 'home' ? 'Homes of workers' : 'Workplaces of residents'}${paid}, per sq mi`, ...classes, shapes: found.map(({ geoid, parts, perSqMi }) => ({ key: geoid, at: classOf(perSqMi), parts })),
        // The area itself is on the map already.
        ...(over?.places.length && { marks: [LINES[lines!.sized]], lines: over.lines, places: over.places.flatMap((place) => { const at = lines!.pairs.findIndex(({ from, to }) => (sideOf(result) === 'work' ? to : from).id === place.key); return at < 0 ? [] : [{ ...place, shape: lines!.first + at }] }) }),
      }
    }
    case 'equity': {
      const hexagons = result.output?.hexagons ?? []
      const { classOf, ...classes } = classesOf(result, hexagons.map(({ trips }) => trips))
      const isShown = result.output ? isShownFor(result.output, result.only) : () => true
      return { unit: equityUnit(result), ...classes, shapes: hexagons.map((one) => ({ key: String(one.id), at: classOf(one.trips), parts: isShown(one) ? partsOfZone(result.output!, one.id) : [] })) }
    }
    case 'routeReach': {
      const segments = segmentsIn(result.output)
      if (segments) {
        return { unit: RATED, labels: [...RATINGS], lines: segments.map(({ route, supports, path }, i) => ({ key: `${route} ${i}`, at: supports, paths: [path] })) }
      }
      const routes = result.output?.routes ?? []
      const { classOf, ...classes } = classesOf(result, routes.filter(({ reached }) => reached).map(reachOf))
      return { unit: `Residents and jobs within ${result.inputs.minutes} min`, ...classes, lines: routes.map((one) => ({ key: one.key, at: classOf(one.reached && reachOf(one)), paths: one.paths })) }
    }
    case 'times': {
      const { measure, minutes } = result.inputs
      if (measure === 'between') return { unit: result.output && hasAreas(result.output) ? 'Median minutes' : 'Minutes', labels: TIME_LABELS, lines: result.output ? arrowsOf(result.output) : [] }
      const hexagons = result.output?.hexagons ?? []
      // The shortest times and the most jobs come first, and both are the darkest.
      const jobs = classesOf(result, hexagons.flatMap(({ value }) => value ?? []))
      const classOf = (value: number | null) => (measure === 'jobs' ? value === null ? null : jobs.labels.length - 1 - jobs.classOf(value)! : classOfTime(value))
      return {
        unit: measure === 'jobs' ? `Jobs within ${minutes} min` : 'Minutes', labels: measure === 'jobs' ? jobs.labels.toReversed() : TIME_LABELS,
        breaks: measure === 'jobs' ? jobs.breaks : null,
        shapes: hexagons.map(({ id, value }) => ({ key: String(id), at: classOf(value), parts: partsOfZone(result.output!, id) })),
      }
    }
    case 'cost': case 'ridership': case 'commingling': return { unit: '', labels: [] }
  }
}
/** The colors of all classes, of which the last are lines over the others. */
const colorsWith = (result: Result, count: number, marks: number, dark: boolean): string[] =>
  [...colorsOf(result, count - marks, dark), ...Array.from({ length: marks }, (_, i) => resultLook(result).colors?.[count - marks + i] ?? markColor(dark))]
const known = [new WeakMap<Result, ShownResult>(), new WeakMap<Result, ShownResult>()] as const
/** `dark` is for a dark base map, where only the colors are others. */
export function shownResult(result: Result, dark = false): ShownResult {
  const of = known[dark ? 1 : 0]
  let shown = of.get(result)
  if (!shown) {
    if (dark) {
      const { classes, ...rest } = shownResult(result)
      const colors = colorsWith(result, classes.length, rest.marks, true)
      shown = { ...rest, classes: classes.map(({ label }, i) => ({ label, color: colors[i]! })) }
    } else {
      const { unit, labels, breaks = null, shapes = [], dots = [], lines = [], places = [], marks = [] } = drawnOf(asAnswered(result))
      const colors = colorsWith(result, labels.length + marks.length, marks.length, false)
      shown = { unit, marks: marks.length, classes: [...labels, ...marks].map((label, i) => ({ label, color: colors[i]! })), breaks, shapes: shapes.flatMap((one, row) => (one.parts.length ? [{ ...one, row }] : [])), dots, lines, places }
    }
    of.set(result, shown)
  }
  return shown
}
