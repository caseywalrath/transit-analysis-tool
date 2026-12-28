// Which zones a result about microtransit or commingling is about, and how zones run: when, what they promise and what an hour costs. A
// polygon that is a microtransit zone has settings of its own, and a result has those for any other polygon.
import type { ReactNode } from 'react'
import { USUAL_ZONE } from '../../engines/microtransit.ts'
import { DAY_END, DAY_TYPES, type DayType } from '../../engines/schedule.ts'
import { DAY_NAMES } from '../../format.ts'
import { designOf, isInside, isZone, serviceFor, zonesOf } from '../../project/microtransit.ts'
import type { ComminglingResult, Id, MicrotransitResult, PolygonFeature, Project, ZoneService } from '../../project/types.ts'
import { store } from '../../session.ts'
import { select } from '../../view.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Picker } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { TipsContext } from '../controls/tips.ts'
import { useField } from '../details/useField.ts'
import { Value } from '../details/Value.tsx'
import { useProject } from '../hooks.ts'
import { ZONE_TIPS } from '../tips.ts'
import { edit, optionsOf, PeriodField, YearField } from './fields.tsx'
import { Inputs } from './inputs.tsx'
import { GrowthFields } from './ParatransitInputs.tsx'
import { serviceSaid, serviceText } from './zoneWords.ts'

type ZoneResult = MicrotransitResult | ComminglingResult
type Own = 'waitMin' | 'perHour' | 'leastVehicles'
/** What a zone or a result says about the service. */
const serviceOf = ({ features, results }: Project, id: Id): ZoneService | undefined => {
  const [feature, result] = [features[id], results[id]]
  return feature ? (feature.type === 'polygon' ? feature.zone : undefined) : (result as ZoneResult | undefined)?.inputs
}
const change = (label: string, id: Id, to: (service: ZoneService) => void) => {
  const result = store.get().results[id] as ZoneResult | undefined
  if (result) return edit(label, result, ({ inputs }) => to(inputs))
  store.edit(label, (draft) => { const service = serviceOf(draft, id); if (service) to(service) })
}
/** One of its numbers. Only one that is not the usual is saved. */
const useOwn = (label: string, id: Id, name: Own) =>
  useField<number | null>(label, [id], (project) => designOf(serviceOf(project, id) ?? {})[name], (draft, _, value) => {
    const service = serviceOf(draft, id)
    if (value === USUAL_ZONE[name]) delete service?.[name]
    else if (value !== null && service) service[name] = value
  })

export function MicrotransitSubject({ result }: { result: MicrotransitResult }) {
  const project = useProject((current) => current)
  return (
    <>
      <Picker label="Zones" sections={optionsOf(project, (id) => project.features[id]?.type === 'polygon')} chosen={result.inputs.zones} onChange={(zones) => { if (zones !== 'all') edit('Set zones', result, ({ inputs }) => { inputs.zones = zones }) }} />
      <ResultService result={result} />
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

/** Whether any polygon of a result goes by what the result says. */
const isShared = (project: Project, { inputs: { zones } }: ZoneResult): boolean => !zones.length || zonesOf(project, zones).some(({ zone }) => !zone)
/** How microtransit zones run, each a way to its own settings, and the settings of the result for any other polygon. */
export function ResultService({ result }: { result: ZoneResult }) {
  const project = useProject((current) => current)
  const own = result.inputs.zones.filter((id) => isZone(project, id))
  return (
    <>
      {own.map((id) => <Row key={id} label={project.features[id]!.name}><button type="button" className="link" onClick={() => select([id])}>{serviceText(serviceFor(project, id, result.inputs))}</button></Row>)}
      {isShared(project, result) && <ServiceFields id={result.id} />}
    </>
  )
}
/** When a zone runs, and how long riders wait. */
function ServiceFields({ id }: { id: Id }) {
  const wait = useOwn('Set average wait', id, 'waitMin')
  return (
    <>
      {DAY_TYPES.map((day) => <HoursField key={day} id={id} day={day} />)}
      <NumberField label="Average wait" unit="min" min={5} max={60} step={5} decimals={0} {...wait} />
    </>
  )
}
/** The hours of a day that has none yet are those of a weekday. */
function HoursField({ id, day }: { id: Id; day: DayType }) {
  const own = useProject((project) => serviceOf(project, id)?.hours[day])
  const name = DAY_NAMES[day]
  return (
    <>
      <Switch label={`${name} service`} checked={!!own} onChange={(isOn) => change('Set hours', id, ({ hours }) => { hours[day] = isOn ? { ...(hours.weekday ?? USUAL_ZONE.hours.weekday) } : null })} />
      {own && <PeriodField label={`${name} hours`} from={own.from} to={own.to} onChange={(from, to) => change('Set hours', id, ({ hours }) => { hours[day] = { from: Math.min(DAY_END - 60, from), to: Math.min(DAY_END, to) } })} />}
    </>
  )
}
const NO_HUB = ''
/** Where many trips go, what an hour costs, and the fewest vehicles. */
function CostFields({ id, areas }: { id: Id; areas: readonly PolygonFeature[] }) {
  const project = useProject((current) => current)
  const hub = serviceOf(project, id)?.hub
  const points = project.order.flatMap((one) => { const point = project.features[one]; return point?.type === 'point' && (one === hub || areas.some(({ parts }) => isInside(parts, point.at))) ? [{ value: one, label: point.name }] : [] })
  const [rate, least] = [useOwn('Set rate', id, 'perHour'), useOwn('Set minimum vehicles', id, 'leastVehicles')]
  return (
    <>
      <SelectField label="Hub" value={hub ?? NO_HUB} options={[{ value: NO_HUB, label: 'None' }, ...points]} onChange={(value) => change('Set hub', id, (service) => { if (value === NO_HUB) delete service.hub; else service.hub = value })} />
      <NumberField label="Rate per hour" unit="$" min={1} max={10_000} decimals={2} {...rate} />
      <NumberField label="Minimum vehicles in service" min={1} max={20} decimals={0} {...least} />
    </>
  )
}
/** The settings of a microtransit zone, which every result about it goes by. */
export function ZoneSection({ zone }: { zone: PolygonFeature & { zone: ZoneService } }) {
  const project = useProject((current) => current)
  return (
    <TipsContext.Provider value={ZONE_TIPS}>
      <Section title="Zone settings">
        {zone.locked ? serviceSaid(project, zone.zone).map(([label, value]) => <Value key={label} label={label}>{value}</Value>) : <><ServiceFields id={zone.id} /><CostFields id={zone.id} areas={[zone]} /></>}
      </Section>
    </TipsContext.Provider>
  )
}

export function MicrotransitInputs({ result, children }: { result: ZoneResult; children?: ReactNode }) {
  const project = useProject((current) => current)
  const { zones, hub, perHour, leastVehicles } = result.inputs
  const { growth, year, adaTrips } = result.kind === 'commingling' ? result.inputs : {} as Partial<ComminglingResult['inputs']>
  const hasCost = isShared(project, result)
  const isChanged = [...(hasCost ? [hub, perHour, leastVehicles] : []), growth, year].some((one) => one !== undefined)
  return (
    <>
      {children}
      <Inputs result={result} onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.hub; delete inputs.perHour; delete inputs.leastVehicles; if ('growth' in inputs) delete inputs.growth; if ('year' in inputs) delete inputs.year }))}>
        {hasCost && <CostFields id={result.id} areas={zonesOf(project, zones).filter(({ zone }) => !zone)} />}
        {result.kind === 'commingling' && adaTrips === undefined && <GrowthFields result={result} />}
        <YearField result={result} />
      </Inputs>
    </>
  )
}
