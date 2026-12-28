// What a result of Travel Times is about, and how it is worked out. From some places it has the area within a time, and otherwise how long
// trips take. Those are two kinds of result, with the same places and transit wherever both have them.
import { ArrowLeftRight, ArrowRight, Briefcase, BusFront, Footprints, MapPin } from 'lucide-react'
import { useRef, useState } from 'react'
import { hasRoutes } from '../../project/routes.ts'
import { mostMinutes, setTravel, travelOf, USUAL_RIDE, USUAL_TIMES, type Travel, type TravelView } from '../../project/travelshed.ts'
import type { Id, ReachResult, TimesResult } from '../../project/types.ts'
import { showAs } from '../../results.ts'
import { store } from '../../session.ts'
import { ChoiceField, TogglesField } from '../controls/Choice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Row } from '../controls/Row.tsx'
import { AROUND } from '../details/words.ts'
import { useProject } from '../hooks.ts'
import { AddPoint, AreaField, DayField, edit, PeriodField, PlacesPicker, RoutesFields, setArea, setDay, transitOf, withUsed, YearField } from './fields.tsx'
import { GeographyFields, GeographySettings } from './Geography.tsx'
import { Inputs, WithinField } from './inputs.tsx'
import { addPointTo } from './setupDraft.ts'

const VIEWS = [
  { value: 'from', label: 'From', full: 'From places', icon: MapPin }, { value: 'to', label: 'To', full: 'To places', icon: ArrowRight },
  { value: 'between', label: 'Between', full: 'Between places', icon: ArrowLeftRight }, { value: 'jobs', label: 'Jobs', full: 'Jobs within reach', icon: Briefcase },
] as const
export const ViewField = ({ value, onChange }: { value: TravelView; onChange: (view: TravelView) => void }) => <ChoiceField label="Show" look="icons" value={value} options={VIEWS} onChange={onChange} />
/** What a result was asked before it showed something else, for when it goes back. Undo has the rest. */
const before = new Map<Id, { reach?: ReachResult['inputs']; times?: TimesResult['inputs'] }>()
function showView(result: ReachResult | TimesResult, view: TravelView): void {
  const { id, kind, inputs } = result
  const { ids, transit } = inputs
  const shared = { ids: [...ids], ...(inputs.future !== undefined && { future: inputs.future }) }
  if (view === 'from') {
    if (kind === 'reach') return
    before.set(id, { ...before.get(id), times: inputs })
    const old = before.get(id)!.reach
    return showAs('Show from places', result, 'reach', (own) => {
      const only = old?.transit?.only
      own.inputs = { ...shared, minutes: [...old?.minutes ?? USUAL_TIMES.transit], ...((!old || old.transit) && { transit: { ...structuredClone(transit!), ...(only && { only }) } }) }
    })
  }
  if (kind === 'times') return edit('Set times', result, (own) => { own.inputs.measure = view })
  before.set(id, { ...before.get(id), reach: inputs })
  const old = before.get(id)!.times
  showAs('Set times', result, 'times', (own, { study: { areaId } }) => {
    const { only: _, ...ride } = structuredClone(transit) ?? { ...USUAL_RIDE }
    own.inputs = { minutes: 45, ...(areaId && { areaId }), ...(old && structuredClone(old)), ...shared, measure: view, transit: ride }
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
      <ViewField value="from" onChange={(view) => showView(result, view)} />
      <PlacesPicker label="From" sections={withUsed(project, (id) => project.features[id]?.type === 'point')} chosen={result.inputs.ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} beside={pointFor(result)} />
      <TravelField inputs={result.inputs} onChange={(travel) => edit('Set travel', result, ({ inputs }) => setTravel(inputs, travel))} />
      {result.inputs.transit && hasRoutes(project) && <RoutesFields result={result} of={transitOf} />}
    </>
  )
}
export function ReachInputs({ result }: { result: ReachResult }) {
  const { minutes, transit } = result.inputs
  const change = (label: string, set: (own: NonNullable<ReachResult['inputs']['transit']>) => void) => edit(label, result, ({ inputs }) => { if (inputs.transit) set(inputs.transit) })
  return (
    <Inputs result={result}>
      {transit && (
        <>
          <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <PeriodField label="Leaving" from={transit.from} to={transit.to} onChange={(from, to) => change('Set period', (own) => Object.assign(own, { from, to }))} />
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

export function TimesSubject({ result }: { result: TimesResult }) {
  const project = useProject((current) => current)
  const { measure, ids } = result.inputs
  return (
    <>
      <ViewField value={measure} onChange={(view) => showView(result, view)} />
      {measure !== 'jobs' && <PlacesPicker label={measure === 'to' ? 'To' : 'Places'} sections={withUsed(project, (id) => project.features[id]?.type === 'point')} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} beside={pointFor(result)} />}
      {measure === 'jobs' && <WithinField result={result} />}
      {measure !== 'between' && <AreaField label="Origin area" canBeNear inputs={result.inputs} none={AROUND} onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />}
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
