import { resultHidden } from './project/studyAreas.ts'
// What the colors on the map mean. The legend on the map and the one in a picture are the same.
import { blend, FAINT, isDrawn, resultLook, shownResult } from './analyses/looks.ts'
import type { Counts, Figure } from './engines/people.ts'
import { isDarkPaper } from './baseMaps.ts'
import { openedFeed } from './feeds.ts'
import { asAnswered } from './project/asAnswered.ts'
import { classesBy, noDataOn } from './project/colorBy.ts'
import { flowJobs, isConnections } from './project/flows.ts'
import { layerLook } from './project/looks.ts'
import { NETWORK_COLORS, type NetworkView } from './project/mapInteraction.ts'
import { hasRoutes, isFeed, type FeedLayer } from './project/routes.ts'
import { segmentsIn } from './project/reached.ts'
import { ridersOf } from './project/riders.ts'
import type { Id, Project, Result, ShapesSource } from './project/types.ts'
import { DAY_NAMES, timeLabel } from './format.ts'
import { SOURCES } from './sources.ts'
import type { Shown } from './timeline.ts'

export interface LegendPart {
  key: string
  title: string
  /** What the values are of. */
  unit: string
  /** The results or layers it is about. */
  ids: readonly Id[]
  /** Whether showing only one of its classes is possible. */
  isResult?: boolean
  /** Colors as they look on the map. */
  rows: { label: string; color: string; /** Of the colors in a feed, those used most, instead of one. */ colors?: string[]; /** Is not one that can show alone. */ isPlain?: boolean }[]
}

const shownIn = (project: Project): Result[] => project.order.flatMap((id) => (project.results[id]?.output && !resultHidden(project, project.results[id]) ? [project.results[id]] : []))

/** The classes of a result as they look over a base map. `paper` is about its color. */
export function classesOn(result: Result, paper: string): { label: string; color: string }[] {
  const { opacity } = resultLook(result)
  return shownResult(result, isDarkPaper(paper)).classes.map(({ label, color }) => ({ label, color: blend(color, opacity, paper) }))
}
/** The stretches of a route between stops that are far apart, which support nothing. */
function gapsOn(result: Result, paper: string): LegendPart['rows'] {
  const hasGaps = result.kind === 'routeReach' && segmentsIn(result.output)?.some(({ supports }) => supports === null)
  return hasGaps ? [{ label: 'No stops', color: blend(noDataOn(isDarkPaper(paper)), resultLook(result).opacity, paper), isPlain: true }] : []
}
/** "Weekday, 7:30 AM". */
export const momentText = ({ day, at }: Pick<Shown, 'day' | 'at'>): string => `${DAY_NAMES[day]}, ${timeLabel(at)}`
/** The peak extent as it looks under what is in service, and what is in service over it. */
export function momentColors(result: Result, paper: string): { under: string[]; now: string[] } {
  const { opacity } = resultLook(result)
  const { classes } = shownResult(result, isDarkPaper(paper))
  const under = classes.map(({ color }) => blend(color, opacity * FAINT, paper))
  return { under, now: classes.map(({ color }, i) => blend(color, opacity, under[i]!)) }
}
/** The rows of an ADA service area while its timeline shows. */
function rowsAt(moment: Shown, paper: string): Pick<LegendPart, 'unit' | 'rows'> {
  const { classes } = shownResult(moment.result)
  const { under, now } = momentColors(moment.result, paper)
  if (moment.isCovered) return { unit: '', rows: classes.map(({ label }, i) => ({ label, color: under[i]! })) }
  // In the order of the classes, so that each can show alone.
  if (moment.result.output!.changed) return { unit: `In service, ${momentText(moment)}`, rows: [...classes.map(({ label }, i) => ({ label, color: now[i]! })), { label: asAnswered(moment.result).inputs.basis === 'all' ? 'All service hours' : 'Peak extent', color: under[0]!, colors: under, isPlain: true }] }
  return { unit: '', rows: [...classes.map(({ label }, i) => ({ label, color: under[i]! })), { label: `In service, ${momentText(moment)}`, color: now[0]! }] }
}
/** What the colors of a map of changes say. It goes by which networks a transit route is in, and by nothing else about it. */
const CHANGES: LegendPart = {
  key: 'changes', ids: [], title: 'Routes removed and added', unit: 'Frequency and alignment not compared',
  rows: [{ label: 'Removed', color: NETWORK_COLORS.existing }, { label: 'Added', color: NETWORK_COLORS.proposed }, { label: 'In both networks', color: NETWORK_COLORS.both }],
}
/** `moment` is what the timeline is at. The transit routes, when their colors are those of changes, then the results and layers that show, in the order of the list. `isOpen` leaves out those whose legend is closed. */
export function legendOf(project: Project, paper: string, network: NetworkView = 'all', moment: Shown | null = null, isOpen: (id: Id) => boolean = () => true): LegendPart[] {
  const results = shownIn(project).filter((result) => isDrawn(result) && isOpen(result.id)).map((result): LegendPart => {
    const { unit } = shownResult(result)
    return { key: result.id, ids: [result.id], title: result.name, isResult: true, unit: result.kind === 'stops' && result.output!.stops.some(({ key }) => ridersOf(project, key)) ? `${unit}, sized by riders` : unit, rows: [...classesOn(result, paper), ...gapsOn(result, paper)], ...(moment?.step && moment.result.id === result.id && rowsAt(moment, paper)) }
  })
  const parts = [...(network === 'changes' && hasRoutes(project) ? [CHANGES] : []), ...results]
  const layers = project.order.flatMap((id) => (project.layers[id] && !project.layers[id].hidden && isOpen(id) ? [project.layers[id]] : []))
  for (const layer of layers) {
    const { by, fill } = layerLook(layer)
    if (!by) continue
    const isArea = !isFeed(layer) && (layer.source as ShapesSource).has.includes('polygon')
    parts.push({ key: layer.id, ids: [layer.id], title: layer.name, unit: by.column, rows: classesBy(by, isDarkPaper(paper)).map(({ label, color }) => ({ label, color: isArea ? blend(color, fill, paper) : color })) })
  }
  const rows = layers.filter((layer) => !layerLook(layer).by).map((layer) => ({ label: layer.name, color: layerLook(layer).color, ...(isFeed(layer) && { colors: mostIn(layer) }) }))
  return rows.length ? [...parts, { key: 'layers', ids: layers.filter((layer) => !layerLook(layer).by).map(({ id }) => id), title: '', unit: '', rows }] : parts
}

/** Up to three colors of a feed's transit routes, those used most first. */
function mostIn(layer: FeedLayer): string[] {
  const { color: plain } = layerLook(layer)
  const uses = new Map<string, number>()
  for (const { color } of openedFeed(layer)?.routes ?? []) uses.set(color ?? plain, (uses.get(color ?? plain) ?? 0) + 1)
  return uses.size ? [...uses].sort(([, a], [, b]) => b - a).slice(0, 3).map(([color]) => color) : [plain]
}

function countsOf({ kind, output }: Result): Counts[] {
  if (!output) return []
  switch (kind) {
    case 'coverage': return output.near.slice(-1)
    case 'reach': return output.times
    case 'adaArea': case 'paratransit': case 'microtransit': case 'commingling': case 'areaProfile': case 'demand': case 'routeReach': case 'ridership': return [output.counts]
    case 'flows': return [{ residents: isConnections(output) ? { value: null, problem: 'none' } : output.fromHome, jobs: flowJobs(output) }]
    case 'equity': return [{ residents: output.residents, jobs: { value: null, problem: 'none' } }]
    case 'times': return output.counts ? [output.counts] : []
    default: return []
  }
}
export interface Credits { streetsFrom: 'overture' | 'openStreetMap' | null; residents: number[]; jobs: number[]; /** From OpenStreetMap. */ hasPlaces: boolean }
/** Where what shows comes from: who published the streets, and the years of the figures. */
export function creditsOf(project: Project, shown: readonly Result[] = shownIn(project)): Credits {
  const from = shown.flatMap(({ output }) => ('streetsFrom' in output! ? output.streetsFrom ?? [] : []))
  const over = shown.flatMap(({ output }) => (output && 'over' in output ? output.over ?? [] : []))
  const years = (of: (counts: Counts) => Figure, more: number[]) => [...new Set([...shown.flatMap((result) => countsOf(result).flatMap((counts) => { const figure = of(counts); return figure.value === null ? [] : figure.years })), ...more])].sort()
  return { streetsFrom: from.includes('overture') ? 'overture' : from[0] ?? null, residents: years(({ residents }) => residents, over.flatMap(({ periods }) => periods)), jobs: years(({ jobs }) => jobs, over.flatMap(({ jobs }) => ('years' in jobs ? jobs.years : []))), hasPlaces: Object.values(project.layers).some(({ source, hidden }) => source.kind === 'shapes' && source.from && !hidden) }
}
/** "2010–2024", or each of them where some are missing. */
export const yearsText = (years: readonly number[]): string => (years.length > 2 && years.at(-1)! - years[0]! === years.length - 1 ? `${years[0]}–${years.at(-1)}` : years.join(', '))
/** Of five-year surveys, by their last years. */
export const surveysText = (years: readonly number[]): string => years.map((year) => `${year - 4}–${year}`).join(', ')
/** The same in words, for a picture. */
export function sourceLine(project: Project): string {
  const { residents, jobs } = creditsOf(project)
  return [
    ...(residents.length ? [`${SOURCES.residents.name} ${surveysText(residents)}`] : []),
    ...(jobs.length ? [`${SOURCES.jobs.name} ${yearsText(jobs)}`] : []),
  ].join(' · ')
}
