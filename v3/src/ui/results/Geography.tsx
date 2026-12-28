import { Grid2x2, Hexagon, Pentagon } from 'lucide-react'
import { HEXAGON_ACRES } from '../../engines/hexagons.ts'
import { censusFor } from '../../project/forecast.ts'
import { CELL_SIZES, type Geography } from '../../project/geography.ts'
import type { DemandResult, Project, TimesResult } from '../../project/types.ts'
import { ChoiceField } from '../controls/Choice.tsx'
import { Picker } from '../controls/Picker.tsx'
import { useProject } from '../hooks.ts'
import { edit, withUsed } from './fields.tsx'

const modes = [
  { value: 'hex', label: 'Hexagons', icon: Hexagon },
  { value: 'census', label: 'Census', full: 'Census areas', icon: Grid2x2 },
  { value: 'custom', label: 'Polygons', icon: Pentagon },
] as const
type Mapped = DemandResult | TimesResult
function geographyChange(result: Mapped, geo: Geography) {
  return (next: Geography) => edit('Set geography', result, ({ inputs }) => {
    if (geo.kind !== next.kind) delete inputs.allocation
    if (next.kind === 'hex' && next.acres === HEXAGON_ACRES) delete inputs.geography
    else inputs.geography = next
  })
}

export function GeographyFields({ result }: { result: Mapped }) {
  const project = useProject((one) => one)
  const geo: Geography = result.inputs.geography ?? { kind: 'hex', acres: HEXAGON_ACRES }
  const change = geographyChange(result, geo)
  const select = (kind: Geography['kind']) => {
    if (kind === geo.kind) return
    if (kind === 'hex') change({ kind, acres: HEXAGON_ACRES })
    else if (kind === 'census') change({ kind, level: project.study.census.level })
    else change({ kind, ids: [] })
  }
  return <>
    <ChoiceField label="Show as" look="icons" value={geo.kind} options={modes} onChange={select} />
    {'ids' in geo && <Picker label="Polygons" sections={withUsed(project, (id) => project.features[id]?.type === 'polygon')} chosen={geo.ids} onChange={(ids) => { if (ids !== 'all') change({ ...geo, ids }) }} />}
    {geo.kind === 'hex' && <ChoiceField label="Cell size" unit="acres" value={String(geo.acres)} options={CELL_SIZES.map((size) => ({ value: String(size), label: String(size), full: `${size} acres` }))} onChange={(value) => change({ ...geo, acres: Number(value) })} />}
    {geo.kind === 'census' && <ChoiceField label="Census areas" value={geo.level} options={[{ value: 'tract', label: 'Tracts' }, { value: 'blockGroup', label: 'Block groups' }]} onChange={(level) => change({ ...geo, level: level === 'tract' ? level : 'blockGroup' })} />}
  </>
}

/** How the counts of an area are shared out, where it is not made of whole blocks. Hexagons have one way. */
export function allocationsOf(project: Project, result: Mapped): { value: string; label: string; full?: string }[] {
  const { kind } = result.inputs.geography ?? { kind: 'hex' }
  const isSeparate = result.kind === 'demand' && !!result.inputs.separate
  if (kind === 'hex' && !isSeparate) return []
  const byLand = result.kind === 'demand' && !result.inputs.without && !censusFor(project, result.inputs.future).future
  const others = [...(byLand ? [{ value: 'land', label: 'Land', full: 'Land area' }] : []), ...(kind === 'census' && !isSeparate ? [{ value: 'whole', label: 'Entire', full: 'Entire area' }] : [])]
  return others.length ? [{ value: 'blocks', label: 'Residents' }, ...others] : []
}
export function GeographySettings({ result }: { result: Mapped }) {
  const options = allocationsOf(useProject((one) => one), result)
  return options.length > 0 && <ChoiceField label="Apportion by" value={options.find(({ value }) => value === result.inputs.allocation)?.value ?? 'blocks'} options={options} onChange={(value) => edit('Set allocation', result, ({ inputs }) => {
    if (value === 'land' || value === 'whole') inputs.allocation = value
    else delete inputs.allocation
  })} />
}
