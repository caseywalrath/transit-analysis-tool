// Which zones a result about microtransit or commingling is about, and how zones run: when, what they promise and what an hour costs. A
// polygon that is a microtransit zone has settings of its own, and a result has those for any other polygon.
import type { ReactNode } from 'react'
import { MOST_VEHICLES, rideLimit } from '../../engines/dispatch.ts'
import { USUAL_ZONE, type TripPattern } from '../../engines/microtransit.ts'
import { DAY_END, DAY_TYPES, type DayType } from '../../engines/schedule.ts'
import { DAY_NAMES } from '../../format.ts'
import { vehicleRulesOf, zoneDemandOf } from '../../project/assumptions.ts'
import { designOf, isNearZone, isZone, leastPlaces, patternOf, placesOf, resultsOn, runs, serviceFor, sharingOf, zonesOf } from '../../project/microtransit.ts'
import type { ComminglingResult, Id, MicrotransitResult, MicrotransitZone, PolygonFeature, Project, ZoneService } from '../../project/types.ts'
import { addResult, runResult } from '../../results.ts'
import { store } from '../../session.ts'
import { select } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { ChoiceField } from '../controls/Choice.tsx'
import { Picker } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { TipsContext } from '../controls/tips.ts'
import { useField } from '../details/useField.ts'
import { Value } from '../details/Value.tsx'
import { useProject, useResults } from '../hooks.ts'
import { ZONE_TIPS } from '../tips.ts'
import { AddPoint, edit, optionsOf, PeriodField, withUsed, YearField } from './fields.tsx'
import { Inputs } from './inputs.tsx'
import { GrowthFields } from './ParatransitInputs.tsx'
import { addPointTo } from './setupDraft.ts'
import { PATTERNS, SHORT_PATTERNS, serviceSaid, serviceText } from './zoneWords.ts'

type ZoneResult = MicrotransitResult | ComminglingResult
type Own = 'perHour' | 'leastVehicles'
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
      {isShared(project, result) && <ServiceFields id={result.id} areas={zonesOf(project, result.inputs.zones).filter(({ zone }) => !zone)} />}
    </>
  )
}
type Change = (label: string, to: (service: ZoneService) => void) => void
interface ServiceProps {
  service: ZoneService
  onChange: Change
  /** One spell of typing is one step to undo. */
  typing?: (label: string) => { onStart: () => void; onEnd: () => void; onCancel: () => void }
}
const typing = (label: string) => ({ onStart: () => store.beginGesture(label), onEnd: store.endGesture, onCancel: store.cancelGesture })
/** The wait and the vehicles follow from each other. Someone sets one of them, and the other shows what comes of it. `zones` have the answer, where there is one. */
export function SizeFields({ service, onChange, typing: spell, zones = [], estimate }: ServiceProps & { zones?: readonly MicrotransitZone[]; /** Works it out, where nothing else in the panel does. */ estimate?: ReactNode }) {
  const { vehicles } = service
  const found = foundIn(zones, vehicles)
  /** Of the one that follows from the other. */
  const follows = (from: string) => ({ placeholder: found ? `${found}, estimated` : estimate ? 'Not estimated' : from, ...(!found && { beside: estimate }) })
  return (
    <>
      <NumberField label="Vehicles in service" min={1} max={MOST_VEHICLES} decimals={0} optional value={vehicles ?? null} {...(!vehicles && follows('From the wait'))}
        onChange={(value) => onChange('Set vehicles', (own) => { if (value === null) delete own.vehicles; else { own.vehicles = value; delete own.waitMin; delete own.leastVehicles } })} {...spell?.('Set vehicles')} />
      <NumberField label={vehicles ? 'Average wait' : 'Target wait'} unit="min" min={5} max={60} step={5} decimals={0} optional={!!vehicles} value={vehicles ? null : designOf(service).waitMin} {...(vehicles && follows('From the vehicles'))}
        onChange={(value) => { if (value !== null) onChange('Set target wait', (own) => { delete own.vehicles; if (value === USUAL_ZONE.waitMin) delete own.waitMin; else own.waitMin = value }) }} {...spell?.('Set target wait')} />
    </>
  )
}
/** In the typical case on the day that the waits are for: the average wait with a given number of vehicles, or else the vehicles that a wait takes. Of several zones, the least and the most. */
function foundIn(zones: readonly MicrotransitZone[], given: number | undefined): string | null {
  const shown = DAY_TYPES.find((type) => zones.some(({ cases }) => cases[1]?.[type]))
  const some = zones.flatMap(({ cases: [, typical] }) => {
    const day = shown && typical?.[shown]
    // An answer from before the change says nothing about it.
    if (!day || day.vehicles === null || (day.served !== undefined) !== !!given || (given && day.vehicles !== given)) return []
    if (given && (!day.trips || day.served === 0)) return []
    return [given ? Math.round(day.averageWait) : day.vehicles]
  })
  if (!some.length) return null
  const [least, most] = [Math.min(...some), Math.max(...some)]
  return least === most ? String(least) : `${least} to ${most}`
}
/** What a result found for the zones that share its settings, or a result about a zone for the zone. */
function answersFor(project: Project, id: Id): readonly MicrotransitZone[] {
  const result = project.results[id] ?? resultsOn(project, id).find(({ kind, locked, output }) => kind === 'microtransit' && !locked && output)
  return result?.kind === 'microtransit' ? result.output?.zones.filter((one) => (result.id === id ? !isZone(project, one.id) : one.id === id)) ?? [] : []
}
/** Where trips go, by which hubs or set points, and the optional local demand rate. */
export function PatternFields({ service, onChange, typing: spell, areas, onAdd }: ServiceProps & { areas: readonly PolygonFeature[]; onAdd: () => void }) {
  const project = useProject((current) => current)
  const pattern = patternOf(service)
  const { points = [], per1000 } = service
  const fits = (id: Id) => { const point = project.features[id]; return point?.type === 'point' && (points.includes(id) || areas.some(({ parts }) => isNearZone(parts, point.at))) }
  const usual = zoneDemandOf(project.study).per1000[1]
  return (
    <>
      <ChoiceField label="Trips" value={pattern} options={(Object.keys(PATTERNS) as TripPattern[]).map((value) => ({ value, label: SHORT_PATTERNS[value], full: PATTERNS[value] }))} onChange={(next) => onChange('Set trips', (own) => {
        if (next === 'anywhere') delete own.pattern
        else own.pattern = next
      })} />
      <Picker label={pattern === 'points' ? 'Set points' : 'Hubs'} sections={withUsed(project, fits)} chosen={points} beside={<AddPoint onClick={onAdd} />} onChange={(next) => onChange('Set points', (own) => { if (next === 'all' || !next.length) delete own.points; else own.points = next })} />
      <NumberField label="Trips per 1,000 people" min={0.1} max={50} decimals={1} optional placeholder={String(usual)} value={per1000 ?? null} onChange={(value) => onChange('Set trip rate', (own) => { if (value === null) delete own.per1000; else own.per1000 = value })} {...spell?.('Set trip rate')} />
    </>
  )
}
/** Asks for the Microtransit result of a zone, and adds one where there is none. */
function EstimateButton({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const { working } = useResults()
  const result = resultsOn(project, id).find(({ kind, locked }) => kind === 'microtransit' && !locked)
  const service = serviceOf(project, id)!
  const lacks = !runs(service) || zonesOf(project, [id]).some(({ parts }) => placesOf(project, parts, service).length < leastPlaces(patternOf(service)))
  const onClick = () => {
    const own = result?.id ?? addResult('microtransit', [id], null)
    if (own) runResult(own)
  }
  return <Button kind="main" disabled={lacks || (!!working && working === result?.id)} onClick={onClick}>Estimate</Button>
}
/** When a zone runs, how it is sized and where its trips go. */
function ServiceFields({ id, areas }: { id: Id; areas: readonly PolygonFeature[] }) {
  const project = useProject((current) => current)
  const service = serviceOf(project, id)
  if (!service) return null
  const rules = vehicleRulesOf(project.study)
  const added = (shortDetours: boolean) => Number((rideLimit(10, { ...rules, shortDetours }) - 10).toFixed(1))
  const tip = `Maximum extra minutes for a 10-minute ride. Off 0, Short detours ${added(true)}, Long detours ${added(false)}.`
  const props: ServiceProps = { service, onChange: (label, to) => change(label, id, to), typing }
  return (
    <>
      {DAY_TYPES.map((day) => <HoursField key={day} id={id} day={day} />)}
      <SizeFields {...props} zones={answersFor(project, id)} estimate={project.features[id] && <EstimateButton id={id} />} />
      <PatternFields {...props} areas={areas} onAdd={() => addPointTo(id, (draft, points) => { const own = serviceOf(draft, id); if (own) own.points = [...new Set([...own.points ?? [], ...points])] })} />
      <TipsContext.Provider value={{ 'Shared rides': tip }}>
        <ChoiceField label="Shared rides" look="strip" value={sharingOf(service)}
          options={(['Off', 'Short detours', 'Long detours'] as const).map((value) => ({ value, label: value }))}
          onChange={(next) => change('Set shared rides', id, (own) => {
            delete own.alone
            delete own.longDetours
            if (next === 'Off') own.alone = true
            if (next === 'Long detours') own.longDetours = true
          })} />
      </TipsContext.Provider>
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
/** What an hour costs, and the fewest vehicles where nobody says how many there are. */
function CostFields({ id }: { id: Id }) {
  const isGiven = useProject((project) => !!serviceOf(project, id)?.vehicles)
  const [rate, least] = [useOwn('Set rate', id, 'perHour'), useOwn('Set minimum vehicles', id, 'leastVehicles')]
  return (
    <>
      <NumberField label="Rate per hour" unit="$" min={1} max={10_000} decimals={2} {...rate} />
      {!isGiven && <NumberField label="Minimum vehicles in service" min={1} max={20} decimals={0} {...least} />}
    </>
  )
}
/** The settings of a microtransit zone, which every result about it goes by. Folded until there is one, since a zone can be there just to be shown. */
export function ZoneSection({ zone }: { zone: PolygonFeature & { zone: ZoneService } }) {
  const project = useProject((current) => current)
  return (
    <TipsContext.Provider value={ZONE_TIPS}>
      <Section title="Zone settings" collapsed={!resultsOn(project, zone.id).length} summary={serviceText(zone.zone)}>
        {zone.locked ? serviceSaid(project, zone.zone).map(([label, value]) => <Value key={label} label={label}>{value}</Value>) : <><ServiceFields id={zone.id} areas={[zone]} /><CostFields id={zone.id} /></>}
      </Section>
    </TipsContext.Provider>
  )
}

export function MicrotransitInputs({ result, children }: { result: ZoneResult; children?: ReactNode }) {
  const project = useProject((current) => current)
  const { perHour, leastVehicles } = result.inputs
  const { growth, year, adaTrips } = result.kind === 'commingling' ? result.inputs : {} as Partial<ComminglingResult['inputs']>
  const hasCost = isShared(project, result)
  const isChanged = [...(hasCost ? [perHour, leastVehicles] : []), growth, year].some((one) => one !== undefined)
  return (
    <>
      {children}
      <Inputs result={result} onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.perHour; delete inputs.leastVehicles; if ('growth' in inputs) delete inputs.growth; if ('year' in inputs) delete inputs.year }))}>
        {hasCost && <CostFields id={result.id} />}
        {result.kind === 'commingling' && adaTrips === undefined && <GrowthFields result={result} />}
        <YearField result={result} />
      </Inputs>
    </>
  )
}
