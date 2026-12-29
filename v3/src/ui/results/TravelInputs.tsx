// What a result of Travel Times is about, and how it is worked out. Of a location it can have the area within a time, and otherwise how long
// trips take. Those are two kinds of result, with the same places and transit wherever both have them.
import { ArrowLeftRight, Briefcase, BusFront, Footprints, MapPin } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { feedKey, hasRoutes } from '../../project/routes.ts'
import { measureFor, mostMinutes, setTravel, shownIn, travelOf, USUAL_RIDE, USUAL_TIMES, type Shown, type Travel } from '../../project/travelshed.ts'
import type { Id, ReachResult, TimesResult } from '../../project/types.ts'
import { showAs } from '../../results.ts'
import { store } from '../../session.ts'
import { ChoiceField, TogglesField } from '../controls/Choice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Row } from '../controls/Row.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { AROUND } from '../details/words.ts'
import { useProject } from '../hooks.ts'
import { AddPoint, AreaField, DayField, edit, PeriodField, PlacesPicker, RoutesFields, setArea, setDay, transitOf, withUsed, YearField } from './fields.tsx'
import { GeographyFields, GeographySettings } from './Geography.tsx'
import { Inputs, WithinField } from './inputs.tsx'
import { addPointTo } from './setupDraft.ts'

const VIEWS = [{ value: 'location', label: 'Location', icon: MapPin }, { value: 'between', label: 'Between', icon: ArrowLeftRight }, { value: 'jobs', label: 'Jobs', full: 'Jobs within reach', icon: Briefcase }] as const
const DIRECTIONS = [{ value: 'from', label: 'From here' }, { value: 'to', label: 'To here' }] as const
const MAPS = [{ value: 'area', label: 'Area within' }, { value: 'minutes', label: 'Minutes' }] as const
/** What it is about, and for a location which way people travel and what the map shows. */
export function ShownFields({ value, onChange }: { value: Shown; onChange: (change: Partial<Shown>) => void }) {
  return (
    <>
      <ChoiceField label="Show" look="icons" value={value.view} options={VIEWS} onChange={(view) => onChange({ view })} />
      {value.view === 'location' && (
        <>
          <Row label="Direction"><Segmented label="Direction" value={value.isTo ? 'to' : 'from'} options={DIRECTIONS} onChange={(way) => onChange({ isTo: way === 'to' })} /></Row>
          <Row label="Map"><Segmented label="Map" value={value.map} options={MAPS} onChange={(map) => onChange({ map })} /></Row>
        </>
      )}
    </>
  )
}
/** What a result was asked before it showed something else, for when it goes back. Undo has the rest. */
const before = new Map<Id, { reach?: ReachResult['inputs']; times?: TimesResult['inputs']; /** Between places, areas can be among them. */ ids?: Id[]; /** The last one of a location. */ location?: Shown }>()
function show(result: ReachResult | TimesResult, change: Partial<Shown>): void {
  const { id, kind, inputs } = result
  const now = shownIn(result)
  // Jobs and trips between places have no direction or map to go by.
  const next = { ...now, ...(change.view === 'location' && now.view !== 'location' && (before.get(id)?.location ?? { map: 'area' as const })), ...change }
  if (now.view === 'location') before.set(id, { ...before.get(id), location: now })
  const { transit } = inputs
  // An area is only a place that trips start or end in between several.
  if (now.view === 'between') before.set(id, { ...before.get(id), ids: inputs.ids })
  const { features } = store.get()
  const places = next.view === 'location' ? inputs.ids.filter((one) => features[one]?.type !== 'polygon') : inputs.ids
  const past = before.get(id)?.ids
  const ids = next.view === 'between' && now.view !== 'between' && past && places.every((one) => past.includes(one)) ? past.filter((one) => features[one] || feedKey(one)) : places
  const shared = { ids: [...ids], ...(inputs.future !== undefined && { future: inputs.future }) }
  if (next.view === 'location' && next.map === 'area') {
    if (kind === 'reach') return edit('Set direction', result, ({ inputs: own }) => { if (next.isTo) own.to = true; else delete own.to })
    before.set(id, { ...before.get(id), times: inputs })
    const old = before.get(id)!.reach
    return showAs('Show area', result, 'reach', (own) => {
      const only = old?.transit?.only
      own.inputs = { ...shared, ...(next.isTo && { to: true }), minutes: [...old?.minutes ?? USUAL_TIMES.transit], ...((!old || old.transit) && { transit: { ...structuredClone(transit!), ...(only && { only }) } }) }
    })
  }
  const measure = measureFor(next)
  if (kind === 'times') return edit('Set times', result, (own) => { Object.assign(own.inputs, { measure, ids: [...ids] }) })
  before.set(id, { ...before.get(id), reach: inputs })
  const old = before.get(id)!.times
  showAs('Set times', result, 'times', (own, { study: { areaId } }) => {
    const { only: _, ...ride } = structuredClone(transit) ?? { ...USUAL_RIDE }
    own.inputs = { minutes: 45, ...(areaId && { areaId }), ...(old && structuredClone(old)), ...shared, measure, transit: ride }
    if (inputs.future === undefined) delete own.inputs.future
  })
}

/** Draws one more point for it. */
const pointFor = ({ id }: ReachResult | TimesResult) => <AddPoint onClick={() => addPointTo(id, ({ results }, points) => { const own = results[id] as ReachResult; own.inputs.ids = [...new Set([...own.inputs.ids, ...points])] })} />
const WAYS = [{ value: 'foot', label: 'On foot', icon: Footprints }, { value: 'transit', label: 'Transit', icon: BusFront }] as const
/** Transit alone leaves out what can only be reached on foot. */
export function TravelField({ inputs, onChange }: { inputs: Pick<ReachResult['inputs'], 'transit'>; onChange: (travel: Travel) => void }) {
  const travel = travelOf(inputs)
  return <TogglesField label="Travel" options={WAYS} value={travel === 'both' ? ['foot', 'transit'] : [travel]} onChange={(ways) => onChange(ways.length > 1 ? 'both' : ways[0]!)} />
}
export function ReachSubject({ result }: { result: ReachResult }) {
  const project = useProject((current) => current)
  return (
    <>
      <ShownFields value={shownIn(result)} onChange={(change) => show(result, change)} />
      <PlacesPicker label="Location" sections={withUsed(project, (id) => project.features[id]?.type === 'point')} chosen={result.inputs.ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} beside={pointFor(result)} />
      <TravelField inputs={result.inputs} onChange={(travel) => edit('Set travel', result, ({ inputs }) => setTravel(inputs, travel))} />
      {result.inputs.transit && hasRoutes(project) && <RoutesFields result={result} of={transitOf} />}
    </>
  )
}
export function ReachInputs({ result }: { result: ReachResult }) {
  const { minutes, to: isTo, transit } = result.inputs
  const change = (label: string, set: (own: NonNullable<ReachResult['inputs']['transit']>) => void) => edit(label, result, ({ inputs }) => { if (inputs.transit) set(inputs.transit) })
  return (
    <Inputs result={result}>
      {transit && (
        <>
          <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <PeriodField label={isTo ? 'Arriving' : 'Leaving'} from={transit.from} to={transit.to} onChange={(from, to) => change('Set period', (own) => Object.assign(own, { from, to }))} />
        </>
      )}
      <MinutesFields minutes={minutes} max={mostMinutes(result.inputs)} onChange={(set) => edit('Set minutes', result, ({ inputs }) => set(inputs.minutes))} />
      <YearField result={result} />
    </Inputs>
  )
}
const TIMES = [0, 1, 2]
/** Up to three times. `onChange` gets what to do to the list of them. */
export const MinutesFields = ({ minutes, max, onChange }: { minutes: readonly number[]; max: number; onChange: (set: (minutes: number[]) => void) => void }) => (
  <Row label="Minutes">
    <div className="times">
      {TIMES.map((at) => <MinutesField key={at} at={at} value={minutes[at] ?? null} max={max} onChange={onChange} />)}
    </div>
  </Row>
)
/** One of them. An emptied one goes once the field is left, so that the others keep their places while typing. */
function MinutesField({ at, value, max, onChange }: { at: number; value: number | null; max: number; onChange: (set: (minutes: number[]) => void) => void }) {
  const names = ['First time', 'Second time', 'Third time']
  const isEmptied = useRef(false)
  /** A new one counts once the field is left: before, 15 would first be 1. */
  const [added, setAdded] = useState<number | null>(null)
  const change = (next: number | null) => {
    if (value === null) return setAdded(next)
    isEmptied.current = next === null
    if (next !== null) onChange((minutes) => { minutes[at] = next })
  }
  const end = () => {
    if (value === null && added !== null) onChange((minutes) => { minutes.push(added) })
    setAdded(null)
    if (isEmptied.current && value !== null) onChange((minutes) => { minutes.splice(at, 1) })
    isEmptied.current = false
    store.endGesture()
  }
  return <NumberField label={names[at]!} hideLabel min={1} max={max} step={5} decimals={0} optional value={value ?? added} onChange={change} onStart={() => store.beginGesture('Set minutes')} onEnd={end} onCancel={() => { setAdded(null); store.cancelGesture() }} />
}

/** Where trips between places start and end. Until someone chooses the ends, those are the places where they start. */
export function EndsFields({ ids, ends, beside, onChange }: { ids: readonly Id[]; ends: readonly Id[] | null; beside: ReactNode; onChange: (change: { ids?: Id[]; ends?: Id[] }) => void }) {
  const project = useProject((current) => current)
  const sections = withUsed(project, (id) => project.features[id]?.type === 'point' || project.features[id]?.type === 'polygon')
  return (
    <>
      <PlacesPicker label="From" sections={sections} chosen={ids} onChange={(chosen) => onChange({ ids: chosen })} beside={beside} />
      <PlacesPicker label="To" sections={sections} chosen={ends ?? ids} onChange={(chosen) => onChange({ ends: chosen })} />
    </>
  )
}
export function TimesSubject({ result }: { result: TimesResult }) {
  const project = useProject((current) => current)
  const { measure, ids, ends } = result.inputs
  return (
    <>
      <ShownFields value={shownIn(result)} onChange={(change) => show(result, change)} />
      {measure === 'between' && <EndsFields ids={ids} ends={ends ?? null} beside={pointFor(result)} onChange={(change) => edit('Set inputs', result, ({ inputs }) => { Object.assign(inputs, change) })} />}
      {(measure === 'from' || measure === 'to') && <PlacesPicker label="Location" sections={withUsed(project, (id) => project.features[id]?.type === 'point')} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} beside={pointFor(result)} />}
      {measure === 'jobs' && <WithinField result={result} />}
      {measure !== 'between' && <AreaField label={measure === 'jobs' ? 'Origin area' : 'Area'} canBeNear inputs={result.inputs} none={AROUND} onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />}
      {measure !== 'between' && <GeographyFields result={result} />}
      <RoutesFields result={result} of={transitOf} />
    </>
  )
}
export function TimesInputs({ result }: { result: TimesResult }) {
  const { measure, transit } = result.inputs
  const change = (label: string, set: (own: TimesResult['inputs']['transit']) => void) => edit(label, result, ({ inputs }) => set(inputs.transit))
  return (
    <Inputs result={result}>
      {measure !== 'between' && <GeographySettings result={result} />}
      <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
      <PeriodField label={measure === 'to' ? 'Arriving' : 'Leaving'} from={transit.from} to={transit.to} onChange={(from, to) => change('Set period', (own) => Object.assign(own, { from, to }))} />
      {measure !== 'between' && <YearField result={result} />}
    </Inputs>
  )
}
