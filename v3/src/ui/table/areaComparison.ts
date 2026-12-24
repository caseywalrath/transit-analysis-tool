import type { Counts, Figure } from '../../engines/people.ts'
import type { Column } from './tableModel.ts'

function warning(label: string, figure?: Figure) {
  if (figure?.value == null) return label + ' unavailable'
  if (figure.problem === 'partial') return label + ' incomplete'
  if (figure.problem === 'years') return label + ' from different years'
  return ''
}

export function comparisonRow(id: string, name: string, size: number, counts: Counts | null | undefined) {
  const residents = counts?.residents.value ?? null
  const jobs = counts?.jobs.value ?? null
  return {
    id, name, size, residents, jobs,
    peopleDensity: size && residents != null ? residents / size : null,
    jobDensity: size && jobs != null ? jobs / size : null,
    status: counts === undefined ? 'Loading…' : [warning('Residents', counts?.residents), warning('Jobs', counts?.jobs)].filter(Boolean).join(', '),
  }
}

export type AreaRow = ReturnType<typeof comparisonRow>
export const areaColumns: Column<AreaRow>[] = [
  { id: 'name', label: 'Study area', value: r => r.name, width: 180 },
  { id: 'status', label: 'Data notes', value: r => r.status, width: 268 },
  { id: 'size', label: 'Sq mi', value: r => r.size, decimals: 3, width: 90 },
  { id: 'residents', label: 'Residents', value: r => r.residents, decimals: 0 },
  { id: 'jobs', label: 'Jobs', value: r => r.jobs, decimals: 0, width: 100 },
  { id: 'peopleDensity', label: 'Residents per sq mi', value: r => r.peopleDensity, decimals: 0, width: 162 },
  { id: 'jobDensity', label: 'Jobs per sq mi', value: r => r.jobDensity, decimals: 0, width: 134 },
]
