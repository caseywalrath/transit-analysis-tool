// The table that compares study areas: their size and people, or what an analysis says about each, asked the same way.
import { ANALYSES, middayOf, questionOf } from '../../analyses/index.ts'
import { EDGES } from '../../engines/frequency.ts'
import { figureOf } from '../../engines/profile.ts'
import type { Counts, Figure } from '../../engines/people.ts'
import type { AreaProfile, Coverage, DayType, Id, Project, Result } from '../../project/types.ts'
import type { Column } from './tableModel.ts'

export type Compared = 'size' | 'areaProfile' | 'coverage'
export interface AreaRow { id: string; name: string; size: number; status: string; figures: Record<string, number | null> }

function warning(label: string, figure?: Figure) {
  if (figure?.value == null) return label + ' unavailable'
  if (figure.problem === 'partial') return label + ' incomplete'
  if (figure.problem === 'years') return label + ' from different years'
  return ''
}
/** Undefined while it is on its way, null when it could not be had. */
export const notesOn = (counts: Counts | null | undefined): string =>
  (counts === undefined ? 'Loading…' : [warning('Residents', counts?.residents), warning('Jobs', counts?.jobs)].filter(Boolean).join(', '))

export function sizeFigures(size: number, counts: Counts | null | undefined): AreaRow['figures'] {
  const [residents, jobs] = [counts?.residents.value ?? null, counts?.jobs.value ?? null]
  const density = (value: number | null) => (size && value !== null ? value / size : null)
  return { residents, jobs, peopleDensity: density(residents), jobDensity: density(jobs) }
}

/** Of the area profile, those that people compare places by. Every other one is in the result itself. */
const PROFILE = ['residents', 'households', 'income', 'minority', 'poverty', 'noVehicle', 'under18', 'over64', 'limitedEnglish', 'disability']
export const profileFigures = ({ total }: Pick<AreaProfile, 'total'>): AreaRow['figures'] => Object.fromEntries(PROFILE.map((id) => [id, total[id]?.value ?? null]))
/** Where a transit route runs at least every 15 minutes. */
const FREQUENT = EDGES.indexOf(15)
export function coverageFigures({ near, whole }: Pick<Coverage, 'near' | 'whole'>): AreaRow['figures'] {
  const of = (key: 'residents' | 'jobs', at: number) => {
    const value = near.at(at)?.[key].value ?? null
    const all = whole?.[key].value
    return { value, share: value !== null && all ? (100 * value) / all : null }
  }
  const [residents, jobs, often, oftenJobs] = [of('residents', -1), of('jobs', -1), of('residents', FREQUENT), of('jobs', FREQUENT)]
  return { nearResidents: residents.value, nearResidentsShare: residents.share, oftenResidentsShare: often.share, nearJobs: jobs.value, nearJobsShare: jobs.share, oftenJobsShare: oftenJobs.share }
}

/** The question of an analysis about one area, with the settings of the project. */
export function questionAbout(project: Project, kind: Exclude<Compared, 'size'>, areaId: Id, { day, time }: { day?: DayType; time?: string } = {}) {
  const inputs = kind === 'areaProfile' ? { ids: [areaId] } : { routes: 'all', areaId, ...(day && { day }), ...(time && { time }) }
  return questionOf(project, { id: areaId, name: ANALYSES[kind].name, kind, inputs, inputsHash: '', output: null } as unknown as Result)
}
export const usualTime = (project: Project) => middayOf(project.study)

const column = (id: string, label: string, decimals: number, width?: number): Column<AreaRow> => ({ id, label, decimals, value: ({ figures }) => figures[id] ?? null, ...(width && { width }) })
const COLUMNS: Record<Compared, Column<AreaRow>[]> = {
  size: [column('residents', 'Residents', 0), column('jobs', 'Jobs', 0, 100), column('peopleDensity', 'Residents per sq mi', 0, 162), column('jobDensity', 'Jobs per sq mi', 0, 134)],
  areaProfile: PROFILE.map((id) => {
    const { label, unit } = figureOf(id)
    return unit === 'percent' ? column(id, `${label}, %`, 1, 150) : column(id, unit === 'dollars' ? `${label}, $` : label, 0, unit === 'dollars' ? 200 : 110)
  }),
  coverage: [
    column('nearResidents', 'Residents served', 0, 136), column('nearResidentsShare', 'Residents served, %', 1, 156), column('oftenResidentsShare', 'Residents, 15 min or better, %', 1, 214),
    column('nearJobs', 'Jobs served', 0, 110), column('nearJobsShare', 'Jobs served, %', 1, 130), column('oftenJobsShare', 'Jobs, 15 min or better, %', 1, 190),
  ],
}
/** Notes only when there are any. */
export const areaColumns = (compared: Compared, rows: readonly AreaRow[]): Column<AreaRow>[] => [
  { id: 'name', label: 'Study area', value: ({ name }) => name, width: 180 },
  ...(rows.some(({ status }) => status) ? [{ id: 'status', label: 'Data notes', value: ({ status }: AreaRow) => status, width: 200 }] : []),
  { id: 'size', label: 'Sq mi', value: ({ size }) => size, decimals: 3, width: 90 },
  ...COLUMNS[compared],
]
