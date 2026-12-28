// Where the residents of an area work, or where its workers live: how many stay inside, and the places with the most.
import type { ReactNode } from 'react'
import { LongList, useRows } from './LongList.tsx'
import { jobsText, shareText } from '../../engines/flows.ts'
import { forgetBreaks } from '../../analyses/looks.ts'
import { payOf, PAYS, ridesFor, SHOWS, sideOf } from '../../project/flows.ts'
import type { CommuteFlows, FlowsResult, ReachByTransit } from '../../project/types.ts'
import { FigureName } from '../FigureName.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Value } from '../details/Value.tsx'
import { useProject } from '../hooks.ts'
import { Picker } from '../controls/Picker.tsx'
import { DayField, edit, optionsOf as listed, PeriodField, RoutesFields, setDay, transitOf } from './fields.tsx'
import { flowFigures } from './figures.ts'
import { Inputs, WithinField } from './inputs.tsx'
import { ZoneField } from './MicrotransitInputs.tsx'

const optionsOf = <T extends string>(names: Record<T, string>) => (Object.keys(names) as T[]).map((value) => ({ value, label: names[value] }))

const BETWEEN = { cities: 'Cities', polygons: 'Polygons' }
export function FlowsSubject({ result }: { result: FlowsResult }): ReactNode {
  const project = useProject((current) => current)
  const { show, between } = result.inputs
  const isTransit = show === 'connections'
  return (
    <>
      <SelectField label="Show" value={isTransit ? 'connections' : sideOf(result)} options={optionsOf(SHOWS)} onChange={(show) => edit('Set direction', result, (draft) => {
        // Colors of areas do not suit lines.
        if (isTransit !== (show === 'connections')) delete draft.look
        if (show === 'work') delete draft.inputs.show
        else draft.inputs.show = show
        if (show === 'connections') draft.inputs.transit ??= ridesFor(draft.inputs)
        forgetBreaks(draft)
      })} />
      {isTransit && <SelectField label="Between" value={between ? 'polygons' : 'cities'} options={optionsOf(BETWEEN)} onChange={(value) => edit('Set between', result, ({ inputs }) => { if (value === 'polygons') inputs.between = []; else delete inputs.between })} />}
      {isTransit && between
        ? <Picker label="Polygons" sections={listed(project, (id) => project.features[id]?.type === 'polygon')} chosen={between} onChange={(ids) => { if (ids !== 'all') edit('Set polygons', result, ({ inputs }) => { inputs.between = ids }) }} />
        : <ZoneField label="Area" value={result.inputs.areaId} onChange={(id) => edit('Set area', result, ({ inputs }) => { inputs.areaId = id })} />}
      {isTransit && result.inputs.transit && <RoutesFields result={result} of={transitOf} />}
      {isTransit && <WithinField result={result} />}
      <SelectField label="Jobs" value={payOf(result)} options={optionsOf(PAYS)} onChange={(pay) => edit('Set jobs', result, (draft) => {
        if (pay === 'low') draft.inputs.pay = pay
        else delete draft.inputs.pay
        forgetBreaks(draft)
      })} />
    </>
  )
}

/** When people leave. Without transit there is nothing to set. */
export function FlowsInputs({ result }: { result: FlowsResult }): ReactNode {
  if (result.inputs.show !== 'connections') return null
  const { day, from, to } = ridesFor(result.inputs)
  const change = (label: string, set: (own: ReachByTransit) => void) => edit(label, result, ({ inputs }) => set(inputs.transit ??= ridesFor(inputs)))
  return (
    <Inputs result={result}>
      <DayField day={day} onChange={(value) => change('Set day', (own) => setDay(own, value))} />
      <PeriodField label="Leaving" from={from} to={to} onChange={(start, end) => change('Set period', (own) => Object.assign(own, { from: start, to: end }))} />
    </Inputs>
  )
}

/** On paper. */
const FEW_PLACES = 6
export function FlowsAnswer({ result, output }: { result: FlowsResult; output: CommuteFlows }): ReactNode {
  const [side, pay] = [sideOf(result), payOf(result)]
  const ranked = output[side].places.filter((place) => place[pay] > 0).sort((a, b) => b[pay] - a[pay])
  const main = useRows(ranked, FEW_PLACES)
  if (!output.years.length) return null
  const { [pay]: total, beyond } = output[side]
  const [inside, ...others] = flowFigures(result)
  return (
    <>
      <div className="c-section">
        <div className="headline"><span><FigureName label={inside!.label} /></span><strong className="num">{inside!.sides[0]!.text || '—'}</strong></div>
        {others.map(({ id, label, sides: [one] }) => one!.text && <Value key={id} label={label}>{one!.text}</Value>)}
      </div>
      {main.length > 0 && (
        <Section title={SHOWS[side]}>
          <LongList count={ranked.length} few={FEW_PLACES} of="All places"><table className="figures">
            <thead><tr><td>Places</td><th scope="col">Jobs</th><th scope="col">Share</th></tr></thead>
            <tbody>
              {main.map(({ id, name, [pay]: jobs }) => <tr key={id}><th scope="row">{name}</th><td className="num">{jobsText(jobs)}</td><td className="num">{shareText(jobs, total)}</td></tr>)}
            </tbody>
          </table></LongList>
          {beyond[pay] > 0 && <div className="more-values"><Value label="Beyond the map">{jobsText(beyond[pay])}</Value></div>}
        </Section>
      )}
    </>
  )
}
