// What the colors on the map mean. The legend on the map and the one in a picture are the same.
import { blend, resultLook, shownResult } from './analyses/looks.ts'
import type { Counts, Figure } from './engines/people.ts'
import { layerLook } from './project/looks.ts'
import type { Project, Result } from './project/types.ts'
import { SOURCES } from './sources.ts'

export interface LegendPart {
  key: string
  title: string
  /** What the values are of. */
  unit: string
  /** Colors as they look on the map. */
  rows: { label: string; color: string }[]
}

const shownIn = (project: Project): Result[] => project.order.flatMap((id) => (project.results[id]?.output && !project.results[id].hidden ? [project.results[id]] : []))

/** The classes of a result as they look over a base map. `paper` is about its color. */
export function classesOn(result: Result, paper: string): { label: string; color: string }[] {
  const { opacity } = resultLook(result)
  return shownResult(result).classes.map(({ label, color }) => ({ label, color: blend(color, opacity, paper) }))
}
/** The results and layers that show, in the order of the list. */
export function legendOf(project: Project, paper: string): LegendPart[] {
  const parts = shownIn(project).map((result): LegendPart => ({ key: result.id, title: result.name, unit: shownResult(result).unit, rows: classesOn(result, paper) }))
  const layers = project.order.flatMap((id) => (project.layers[id] && !project.layers[id].hidden ? [project.layers[id]] : []))
  const rows = layers.map((layer) => ({ label: layer.name, color: layerLook(layer).color }))
  return rows.length ? [...parts, { key: 'layers', title: '', unit: '', rows }] : parts
}

const countsOf = ({ kind, output }: Result): Counts[] => (!output ? [] : kind === 'coverage' ? [output.near] : kind === 'reach' ? output.times : [output.counts])
export interface Credits { streetsFrom: 'overture' | 'openStreetMap' | null; residents: number[]; jobs: number[] }
/** Where what shows comes from: who published the streets, and the years of the figures. */
export function creditsOf(project: Project): Credits {
  const shown = shownIn(project)
  const from = shown.flatMap(({ output }) => output!.streetsFrom ?? [])
  const years = (of: (counts: Counts) => Figure) => [...new Set(shown.flatMap((result) => countsOf(result).flatMap((counts) => { const figure = of(counts); return figure.value === null ? [] : figure.years })))].sort()
  return { streetsFrom: from.includes('overture') ? 'overture' : from[0] ?? null, residents: years(({ residents }) => residents), jobs: years(({ jobs }) => jobs) }
}
/** The same in words, for a picture. */
export function sourceLine(project: Project): string {
  const { residents, jobs } = creditsOf(project)
  return [
    ...residents.map((year) => `${SOURCES.residents.name} ${year - 4}–${year}`),
    ...(jobs.length ? [`${SOURCES.jobs.name} ${jobs.join(', ')}`] : []),
  ].join(' · ')
}
