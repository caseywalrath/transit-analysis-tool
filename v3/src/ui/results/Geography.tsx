import { Grid2x2, Hexagon, Pentagon, PersonStanding } from 'lucide-react'
import { HEXAGON_ACRES } from '../../engines/hexagons.ts'
import { censusFor } from '../../project/forecast.ts'
import { CELL_SIZES, type Geography } from '../../project/geography.ts'
import type { DemandResult, TimesResult } from '../../project/types.ts'
import { ChoiceField } from '../controls/Choice.tsx'
import { Picker } from '../controls/Picker.tsx'
import { RuleRow } from '../details/NearSection.tsx'
import { useProject } from '../hooks.ts'
import { edit, withUsed } from './fields.tsx'

const modes = [
  { value: 'hex', label: 'Hexagons', icon: Hexagon },
  { value: 'census', label: 'Census', full: 'Census areas', icon: Grid2x2 },
  { value: 'custom', label: 'Polygons', icon: Pentagon },
  { value: 'walk', label: 'Walks', full: 'Walksheds', icon: PersonStanding },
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
    else if (kind === 'custom') change({ kind, ids: [] })
    else change({ kind, ids: [], rule: { along: 'streets', minutes: 10 } })
  }
  return <>
    <ChoiceField label="Show as" look="icons" value={geo.kind} options={modes.filter(({ value }) => result.kind === 'demand' || value !== 'walk')} onChange={select} />
    {'ids' in geo && <Picker label={geo.kind === 'walk' ? 'Origins' : 'Polygons'} sections={withUsed(project, (id) => project.features[id]?.type === (geo.kind === 'walk' ? 'point' : 'polygon'))} chosen={geo.ids} onChange={(ids) => { if (ids !== 'all') change({ ...geo, ids }) }} />}
  </>
}

export function GeographySettings({ result }: { result: Mapped }) {
  const project = useProject((one) => one)
  const geo: Geography = result.inputs.geography ?? { kind: 'hex', acres: HEXAGON_ACRES }
  const land = result.kind === 'demand' && !result.inputs.without && !censusFor(project, result.inputs.future).future
  const options = [{ value: 'blocks', label: 'Residents' }, ...(land ? [{ value: 'land', label: 'Land', full: 'Land area' }] : []), ...(geo.kind === 'census' ? [{ value: 'whole', label: 'Entire', full: 'Entire area' }] : [])]
  const change = geographyChange(result, geo)
  return <>
    {geo.kind === 'hex' && <ChoiceField label="Cell size" unit="acres" value={String(geo.acres)} options={CELL_SIZES.map((size) => ({ value: String(size), label: String(size), full: `${size} acres` }))} onChange={(value) => change({ ...geo, acres: Number(value) })} />}
    {geo.kind === 'census' && <ChoiceField label="Census areas" value={geo.level} options={[{ value: 'tract', label: 'Tracts' }, { value: 'blockGroup', label: 'Block groups' }]} onChange={(level) => change({ ...geo, level: level === 'tract' ? level : 'blockGroup' })} />}
    {geo.kind === 'walk' && <RuleRow label="Within" ids={[result.id]} get={({ results }, id) => {
      const own = (results[id] as Mapped).inputs.geography
      return own?.kind === 'walk' ? own.rule : geo.rule
    }} set={({ results }, id, rule) => {
      const own = (results[id] as Mapped).inputs.geography
      if (own?.kind === 'walk') own.rule = rule
    }} />}
    {geo.kind !== 'hex' && options.length > 1 && <ChoiceField label="Apportion by" value={options.find(({ value }) => value === result.inputs.allocation)?.value ?? 'blocks'} options={options} onChange={(value) => edit('Set allocation', result, ({ inputs }) => {
      if (value === 'land' || value === 'whole') inputs.allocation = value
      else delete inputs.allocation
    })} />}
  </>
}
