// The rows and columns behind a result.
import { routesIn } from '../../analyses/index.ts'
import { FIGURES, type FigureKind, type Profile } from '../../engines/profile.ts'
import { itemOf, nameOf } from '../../project/items.ts'
import type { AreaProfileResult, CoverageResult, Id, Project, Reached, ReachResult, Result } from '../../project/types.ts'
import type { Cell, Column } from '../table/tableModel.ts'

export interface Line { id: Id }
export interface ResultTable {
  columns: Column<Line>[]
  rows: Line[]
  total?: Record<string, Cell>
  /** Only in a file: margins of error. */
  more: Column<Line>[]
}

const round = (value: number | null | undefined, digits = 0): number | null => (value == null ? null : Number(value.toFixed(digits)))
const nameColumn = (project: Project): Column<Line> => ({ id: 'name', label: 'Name', width: 220, value: ({ id }) => { const item = itemOf(project, id); return item ? nameOf(item) : '' } })

function coverageTable(project: Project, result: CoverageResult): ResultTable {
  const found = result.output!.routes
  const number = (id: string, label: string, value: (one: (typeof found)[Id]) => number | null, width?: number): Column<Line> => ({ id, label, width, decimals: 0, value: (row) => (found[row.id] ? value(found[row.id]!) : null) })
  const { near } = result.output!
  return {
    columns: [
      { id: 'number', label: 'Number', width: 90, value: ({ id }) => project.transitRoutes[id]?.number ?? '' },
      { id: 'name', label: 'Name', width: 220, value: ({ id }) => project.transitRoutes[id]?.name ?? '' },
      number('every', 'Every (min)', ({ every }) => every),
      number('residents', 'Residents', ({ residents }) => round(residents.value)),
      number('jobs', 'Jobs', ({ jobs }) => round(jobs.value)),
      number('alone', 'Residents near no other', ({ alone }) => round(alone), 180),
    ],
    rows: routesIn(project, result).filter(({ id }) => found[id]).map(({ id }) => ({ id })),
    total: { number: 'All', residents: round(near.residents.value), jobs: round(near.jobs.value) },
    more: [],
  }
}

function reachTable(project: Project, result: ReachResult): ResultTable {
  const { times, each } = result.output!
  const ids = result.inputs.ids.filter((id) => each[id])
  const parts: { key: string; label: string; of: (one: Reached) => number | null; decimals: number }[] = [
    { key: 'residents', label: 'Residents', of: ({ residents }) => round(residents.value), decimals: 0 },
    { key: 'jobs', label: 'Jobs', of: ({ jobs }) => round(jobs.value), decimals: 0 },
    { key: 'sqMi', label: 'Sq mi', of: ({ sqMi }) => round(sqMi, 2), decimals: 2 },
  ]
  const cells = times.flatMap(({ minutes }, at) => parts.map((part) => ({ ...part, at, id: `${part.key}${minutes}`, label: `${part.label}, ${minutes} min` })))
  return {
    columns: [nameColumn(project), ...cells.map(({ id, label, of, at, decimals }): Column<Line> => ({ id, label, decimals, value: (row) => { const one = each[row.id]?.[at]; return one ? of(one) : null } }))],
    rows: ids.map((id) => ({ id })),
    ...(ids.length > 1 && { total: { name: 'All', ...Object.fromEntries(cells.map(({ id, of, at }) => [id, of(times[at]!)])) } }),
    more: [],
  }
}

const UNITS: Partial<Record<FigureKind['unit'], string>> = { percent: ' (%)', dollars: ' ($)', sqMi: ' (sq mi)' }
const digitsOf = ({ unit }: FigureKind) => (unit === 'percent' ? 1 : unit === 'sqMi' ? 2 : 0)
function profileTable(project: Project, result: AreaProfileResult): ResultTable {
  const { total, each } = result.output!
  const ids = result.inputs.ids.filter((id) => each[id])
  const known = FIGURES.filter(({ id }) => total[id] && total[id].value !== null)
  const of = (profile: Profile | undefined, id: string, part: 'value' | 'margin', digits: number) => round(profile?.[id]?.[part], digits)
  return {
    columns: [nameColumn(project), ...known.map((figure): Column<Line> => ({ id: figure.id, label: `${figure.label}${UNITS[figure.unit] ?? ''}`, width: 150, decimals: digitsOf(figure), value: (row) => of(each[row.id], figure.id, 'value', digitsOf(figure)) }))],
    rows: ids.map((id) => ({ id })),
    ...(ids.length > 1 && { total: { name: 'All', ...Object.fromEntries(known.flatMap((figure) => [[figure.id, of(total, figure.id, 'value', digitsOf(figure))], [`${figure.id}±`, of(total, figure.id, 'margin', digitsOf(figure))]])) } }),
    more: known.filter(({ id }) => total[id]!.margin !== undefined).map((figure): Column<Line> => ({ id: `${figure.id}±`, label: `${figure.label} ±`, value: (row) => of(each[row.id], figure.id, 'margin', digitsOf(figure)) })),
  }
}

/** Null until there is an answer. */
export function resultTable(project: Project, result: Result): ResultTable | null {
  if (!result.output) return null
  switch (result.kind) {
    case 'coverage': return coverageTable(project, result)
    case 'reach': return reachTable(project, result)
    case 'areaProfile': return profileTable(project, result)
  }
}
