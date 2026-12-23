// The future year that figures are for: which are on offer, and what a question has to say about the one chosen.
import { columnsFor, futureYears, type FutureColumns } from '../engines/forecast.ts'
import { isShapes, type ShapesLayer } from './routes.ts'
import type { FutureYear, Id, Project, Study } from './types.ts'

/** The census of a question, with the change until a future year if there is one. */
export type CensusAsked = Study['census'] & { future?: { fileId: Id; columns: FutureColumns } }

const forecasts = ({ layers, order }: Project) => order.flatMap((id): ShapesLayer[] => { const layer = layers[id]; return layer && isShapes(layer) && layer.source.forecast ? [layer] : [] })
/** Every year of every forecast. The layer is only named where there are several. */
export function yearsAhead(project: Project): (FutureYear & { label: string })[] {
  const all = forecasts(project)
  return all.flatMap(({ id, name, source }) => futureYears(source.forecast!).map(({ year }) => ({ layerId: id, year, label: all.length > 1 ? `${year}, ${name}` : String(year) })))
}
export const isOffered = (project: Project, one: FutureYear) => yearsAhead(project).some(({ layerId, year }) => layerId === one.layerId && year === one.year)
/** The one of a result, else that of the project. Null is today. */
export const futureOf = (project: Project, own: FutureYear | null | undefined): FutureYear | null => (own === undefined ? project.study.future : own)

export function censusFor(project: Project, own?: FutureYear | null): CensusAsked {
  const { census } = project.study
  const future = futureOf(project, own)
  const layer = future && project.layers[future.layerId]
  const columns = layer && isShapes(layer) && layer.source.forecast ? columnsFor(layer.source.forecast, future.year) : null
  return columns ? { ...census, future: { fileId: layer!.source.fileId, columns } } : census
}

/** Lets go of years that are gone, after a layer or its columns change. */
export function tidyFutures(draft: Project): void {
  if (draft.study.future && !isOffered(draft, draft.study.future)) draft.study.future = null
  for (const { inputs } of Object.values(draft.results)) if ('future' in inputs && inputs.future && !isOffered(draft, inputs.future)) delete inputs.future
}
/** Gives a year of a forecast another number. Whatever used it still does. */
export function renameYear(draft: Project, layerId: Id, at: number, year: number): void {
  const layer = draft.layers[layerId]
  const row = layer && isShapes(layer) ? layer.source.forecast?.years[at] : undefined
  if (!row) return
  const uses = [draft.study.future, ...Object.values(draft.results).map(({ inputs }) => ('future' in inputs ? inputs.future : null))]
  for (const use of uses) if (use && use.layerId === layerId && use.year === row.year) use.year = year
  row.year = year
  tidyFutures(draft)
}
