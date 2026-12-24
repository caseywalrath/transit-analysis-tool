import { Footprints, Grid2X2, Hexagon, Pentagon } from 'lucide-react'
import { shadeBy } from '../../analyses/looks.ts'
import { SHADES } from '../../analyses/shades.ts'
import { HEXAGON_ACRES } from '../../engines/hexagons.ts'
import { censusFor } from '../../project/forecast.ts'
import { CELL_SIZES, type Geography } from '../../project/geography.ts'
import type { DemandResult, TimesResult } from '../../project/types.ts'
import { Picker } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { RuleRow } from '../details/NearSection.tsx'
import { useProject } from '../hooks.ts'
import { edit, withUsed } from './fields.tsx'

const modes = [
  { value: 'hex', label: 'Hexagons', icon: Hexagon },
  { value: 'census', label: 'Census areas', icon: Grid2X2 },
  { value: 'custom', label: 'Polygons', icon: Pentagon },
  { value: 'walk', label: 'Walksheds', icon: Footprints },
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
    <Row label="Geography"><Segmented label="Geography" value={geo.kind} options={modes.filter(({ value }) => result.kind === 'demand' || value !== 'walk').map((one) => ({ ...one, iconOnly: true }))} onChange={select} /></Row>
    {'ids' in geo && <Picker label={geo.kind === 'walk' ? 'Origins' : 'Polygons'} sections={withUsed(project, (id) => project.features[id]?.type === (geo.kind === 'walk' ? 'point' : 'polygon'))} chosen={geo.ids} onChange={(ids) => { if (ids !== 'all') change({ ...geo, ids }) }} />}
  </>
}

export function GeographySettings({ result }: { result: Mapped }) {
  const project = useProject((one) => one)
  const geo: Geography = result.inputs.geography ?? { kind: 'hex', acres: HEXAGON_ACRES }
  const land = result.kind === 'demand' && !result.inputs.without && !censusFor(project, result.inputs.future).future
  const options = [{ value: 'blocks', label: 'Census blocks' }, ...(land ? [{ value: 'land', label: 'By land area' }] : []), ...(geo.kind === 'census' ? [{ value: 'whole', label: 'Whole census areas' }] : [])]
  const change = geographyChange(result, geo)
  return <>
    {geo.kind === 'hex' && <SelectField label="Cell size" value={String(geo.acres)} options={CELL_SIZES.map((size) => ({ value: String(size), label: size + ' acres' }))} onChange={(value) => change({ ...geo, acres: Number(value) })} />}
    {geo.kind === 'census' && <SelectField label="Census areas" value={geo.level} options={[{ value: 'tract', label: 'Tracts' }, { value: 'blockGroup', label: 'Block groups' }]} onChange={(level) => change({ ...geo, level: level === 'tract' ? level : 'blockGroup' })} />}
    {geo.kind === 'walk' && <RuleRow label="Within" ids={[result.id]} get={({ results }, id) => {
      const own = (results[id] as Mapped).inputs.geography
      return own?.kind === 'walk' ? own.rule : geo.rule
    }} set={({ results }, id, rule) => {
      const own = (results[id] as Mapped).inputs.geography
      if (own?.kind === 'walk') own.rule = rule
    }} />}
    {geo.kind !== 'hex' && options.length > 1 && <SelectField label="Allocation" value={options.find(({ value }) => value === result.inputs.allocation)?.value ?? 'blocks'} options={options} onChange={(value) => edit('Set allocation', result, ({ inputs }) => {
      if (value === 'land' || value === 'whole') inputs.allocation = value
      else delete inputs.allocation
    })} />}
  </>
}

export function MapMeasure({ result }: { result: DemandResult }) {
  if (result.inputs.without?.network === 'compare') return null
  return <SelectField label="Map measure" value={result.shade} options={SHADES.map(({ id, label }) => ({ value: id, label }))} onChange={(id) => edit('Color map', result, (own) => shadeBy(own, id))} />
}
