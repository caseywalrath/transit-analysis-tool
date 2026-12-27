// Which zones a result about microtransit or commingling is about, when they run, what they promise and what an hour costs.
import type { ReactNode } from 'react'
import { USUAL_ZONE } from '../../engines/microtransit.ts'
import { DAY_END, DAY_TYPES, type DayType } from '../../engines/schedule.ts'
import { DAY_NAMES } from '../../format.ts'
import { designOf, isInside, zonesOf } from '../../project/microtransit.ts'
import type { ComminglingResult, Id, MicrotransitResult } from '../../project/types.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Picker } from '../controls/Picker.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { useField } from '../details/useField.ts'
import { useProject } from '../hooks.ts'
import { edit, optionsOf, PeriodField, YearField } from './fields.tsx'
import { Inputs } from './inputs.tsx'
import { GrowthFields } from './ParatransitInputs.tsx'

type ZoneResult = MicrotransitResult | ComminglingResult
type Own = 'waitMin' | 'perHour' | 'leastVehicles'
/** One of its numbers. Only one that is not the usual is saved. */
const useOwn = (label: string, { id }: ZoneResult, name: Own) =>
  useField<number | null>(label, [id], ({ results }) => designOf((results[id] as ZoneResult | undefined)?.inputs ?? { zones: [], hours: USUAL_ZONE.hours })[name], (draft, _, value) => {
    const { inputs } = draft.results[id] as ZoneResult
    if (value === USUAL_ZONE[name]) delete inputs[name]
    else if (value !== null) inputs[name] = value
  })

export function MicrotransitSubject({ result }: { result: MicrotransitResult }) {
  const project = useProject((current) => current)
  return (
    <>
      <Picker label="Zones" sections={optionsOf(project, (id) => project.features[id]?.type === 'polygon')} chosen={result.inputs.zones} onChange={(zones) => { if (zones !== 'all') edit('Set zones', result, ({ inputs }) => { inputs.zones = zones }) }} />
      <ServiceFields result={result} />
    </>
  )
}
const NO_ZONE = ''
/** One polygon. */
export function ZoneField({ label = 'Zone', value = NO_ZONE, onChange }: { label?: string; value: Id | undefined; onChange: (id: Id) => void }) {
  const project = useProject((current) => current)
  const zones = project.order.flatMap((id) => { const zone = project.features[id]; return zone?.type === 'polygon' ? [{ value: id, label: zone.name }] : [] })
  return <SelectField label={label} value={value} options={[...(value === NO_ZONE ? [{ value: NO_ZONE, label: 'None' }] : []), ...zones]} onChange={(id) => { if (id !== NO_ZONE) onChange(id) }} />
}
/** When the zones run, and how long riders wait. */
export function ServiceFields({ result }: { result: ZoneResult }) {
  const wait = useOwn('Set average wait', result, 'waitMin')
  return (
    <>
      {DAY_TYPES.map((day) => <HoursField key={day} result={result} day={day} />)}
      <NumberField label="Average wait" unit="min" min={5} max={60} step={5} decimals={0} {...wait} />
    </>
  )
}
/** The hours of a day that has none yet are those of a weekday. */
function HoursField({ result, day }: { result: ZoneResult; day: DayType }) {
  const { hours } = result.inputs
  const own = hours[day]
  const name = DAY_NAMES[day]
  return (
    <>
      <Switch label={`${name} service`} checked={!!own} onChange={(isOn) => edit('Set hours', result, ({ inputs }) => { inputs.hours[day] = isOn ? { ...(inputs.hours.weekday ?? USUAL_ZONE.hours.weekday) } : null })} />
      {own && <PeriodField label={`${name} hours`} from={own.from} to={own.to} onChange={(from, to) => edit('Set hours', result, ({ inputs }) => { inputs.hours[day] = { from: Math.min(DAY_END - 60, from), to: Math.min(DAY_END, to) } })} />}
    </>
  )
}

const NO_HUB = ''
export function MicrotransitInputs({ result, children }: { result: ZoneResult; children?: ReactNode }) {
  const project = useProject((current) => current)
  const { zones, hub, perHour, leastVehicles } = result.inputs
  const { growth, year, adaTrips } = result.kind === 'commingling' ? result.inputs : {} as Partial<ComminglingResult['inputs']>
  const isChanged = [hub, perHour, leastVehicles, growth, year].some((one) => one !== undefined)
  const areas = zonesOf(project, zones)
  const points = project.order.flatMap((id) => { const point = project.features[id]; return point?.type === 'point' && (id === hub || areas.some(({ parts }) => isInside(parts, point.at))) ? [{ value: id, label: point.name }] : [] })
  const [rate, least] = [useOwn('Set rate', result, 'perHour'), useOwn('Set minimum vehicles', result, 'leastVehicles')]
  return (
    <>
      {children}
      <Inputs result={result} onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.hub; delete inputs.perHour; delete inputs.leastVehicles; if ('growth' in inputs) delete inputs.growth; if ('year' in inputs) delete inputs.year }))}>
        <SelectField label="Hub" value={hub ?? NO_HUB} options={[{ value: NO_HUB, label: 'None' }, ...points]} onChange={(value) => edit('Set hub', result, ({ inputs }) => { if (value === NO_HUB) delete inputs.hub; else inputs.hub = value })} />
        <NumberField label="Rate per hour" unit="$" min={1} max={10_000} decimals={2} {...rate} />
        <NumberField label="Minimum vehicles in service" min={1} max={20} decimals={0} {...least} />
        {result.kind === 'commingling' && adaTrips === undefined && <GrowthFields result={result} />}
        <YearField result={result} />
      </Inputs>
    </>
  )
}
