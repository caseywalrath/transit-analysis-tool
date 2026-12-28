// Where the residents of an area work, or where its workers live: how many stay inside, and the places with the most.
import type { ReactNode } from 'react'
import { LongList, useRows } from './LongList.tsx'
import { jobsText, shareText } from '../../engines/flows.ts'
import { forgetBreaks } from '../../analyses/looks.ts'
import { hasTrips, isConnections, isRidden, linesOf, payOf, PAYS, ridesFor, SHOWS, sideOf } from '../../project/flows.ts'
import type { CommuteFlows, FlowLines, FlowsResult, ReachByTransit } from '../../project/types.ts'
import { FigureName } from '../FigureName.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Value } from '../details/Value.tsx'
import { useProject } from '../hooks.ts'
import { Picker } from '../controls/Picker.tsx'
import { DayField, edit, optionsOf as listed, PeriodField, RoutesFields, setDay, transitOf } from './fields.tsx'
import { flowFigures } from './figures.ts'
import { ChosenPair, PairsSection, setCity } from './ConnectionsAnswer.tsx'
import { BETWEEN, LINES } from './flowWords.ts'
import { Inputs, WithinField } from './inputs.tsx'
import { PolygonField } from './PolygonField.tsx'
import { view } from '../../view.ts'

const optionsOf = <T extends string>(names: Record<T, string>) => (Object.keys(names) as T[]).map((value) => ({ value, label: names[value] }))

const [NO_LINES, CHANGE, ALL] = ['none', 'change', 'all'] as const
/** What lines the map has, and how wide they are. A map of areas goes without them when nobody asked. */
function LinesField({ result }: { result: FlowsResult }) {
  const { show, lines } = result.inputs
  const isBetween = show === 'connections'
  const isCompared = isBetween && result.inputs.transit?.network === 'compare'
  const usual = isCompared ? CHANGE : isBetween ? 'without' : NO_LINES
  const options = [
    ...(isBetween ? [] : [{ value: NO_LINES, label: 'None' }]), ...(isCompared ? [{ value: CHANGE, label: 'What changes' }] : []), ...optionsOf(LINES),
  ]
  return (
    <SelectField<FlowLines | typeof NO_LINES | typeof CHANGE> label="Lines" value={lines ?? usual} options={options} onChange={(value) => edit('Set lines', result, (draft) => {
      const { inputs } = draft
      // Colors of one kind of line do not suit another.
      if (isBetween) delete draft.look
      if (value === NO_LINES || value === CHANGE) delete inputs.lines
      else inputs.lines = value
      if (isRidden(inputs.lines)) inputs.transit ??= ridesFor(inputs)
    })} />
  )
}
/** One place of Connections, with only its own lines. */
function CityField({ result }: { result: FlowsResult }) {
  const { inputs: { city, between }, output } = result
  const areas = isConnections(output) ? output.areas : []
  const options = areas.map(({ id, name }) => ({ value: id, label: name })).sort((a, b) => a.label.localeCompare(b.label))
  if (options.length < 2) return null
  return <SelectField label={between ? 'Polygon' : 'City'} value={city && areas.some(({ id }) => id === city) ? city : ALL} options={[{ value: ALL, label: 'All' }, ...options]} onChange={(value) => setCity(result, value === ALL ? null : value)} />
}

export function FlowsSubject({ result }: { result: FlowsResult }): ReactNode {
  const project = useProject((current) => current)
  const { show, between } = result.inputs
  const isBetween = show === 'connections'
  const isByTransit = hasTrips(result.inputs)
  return (
    <>
      <SelectField label="Show" value={isBetween ? 'connections' : sideOf(result)} options={optionsOf(SHOWS)} onChange={(show) => edit('Set direction', result, (draft) => {
        const { inputs } = draft
        // Colors of areas do not suit lines.
        if (isBetween !== (show === 'connections')) delete draft.look
        if (show === 'work') delete inputs.show
        else inputs.show = show
        // A map of areas starts with all commutes, since those by transit trip have to be calculated again.
        if (isBetween && show !== 'connections' && isRidden(inputs.lines)) inputs.lines = 'all'
        if (hasTrips(inputs)) inputs.transit ??= ridesFor(inputs)
        forgetBreaks(draft)
      })} />
      {isBetween && <SelectField label="Between" value={between ? 'polygons' : 'cities'} options={optionsOf(BETWEEN)} onChange={(value) => edit('Set between', result, ({ inputs }) => { delete inputs.city; if (value === 'polygons') inputs.between = []; else delete inputs.between })} />}
      {isBetween && between
        ? <Picker label="Polygons" sections={listed(project, (id) => project.features[id]?.type === 'polygon')} chosen={between} onChange={(ids) => { if (ids !== 'all') edit('Set polygons', result, ({ inputs }) => { inputs.between = ids }) }} />
        : <PolygonField label="Area" value={result.inputs.areaId} onChange={(id) => edit('Set area', result, ({ inputs }) => { inputs.areaId = id })} />}
      <LinesField result={result} />
      {isBetween && <CityField result={result} />}
      {isByTransit && result.inputs.transit && <RoutesFields result={result} of={transitOf} canCompare={isBetween} />}
      {isByTransit && <WithinField result={result} />}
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
  if (!hasTrips(result.inputs)) return null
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
  const lines = linesOf(result)
  if (!output.years.length) return null
  const { [pay]: total, beyond } = output[side]
  const [inside, ...others] = flowFigures(result)
  /** The line of a place, if it has one on the map. */
  const lineTo = (id: string) => { const at = lines?.isPlain ? lines.pairs.findIndex(({ from, to, path }) => path && (from.id === id || to.id === id)) : -1; return at < 0 ? undefined : lines!.first + at }
  return (
    <>
      <div className="c-section">
        <div className="headline"><span><FigureName label={inside!.label} /></span><strong className="num">{inside!.sides[0]!.text || '—'}</strong></div>
        {others.map(({ id, label, sides: [one] }) => one!.text && <Value key={id} label={label}>{one!.text}</Value>)}
      </div>
      {lines && <ChosenPair result={result} lines={lines} />}
      {lines && !lines.isPlain && <PairsSection lines={lines} />}
      {main.length > 0 && (
        <Section title={SHOWS[side]}>
          <LongList count={ranked.length} few={FEW_PLACES} of="All places"><table className="figures">
            <thead><tr><td>Places</td><th scope="col">Jobs</th><th scope="col">Share</th></tr></thead>
            <tbody>
              {main.map(({ id, name, [pay]: jobs }) => {
                const line = lineTo(id)
                return <tr key={id}><th scope="row">{line === undefined ? name : <button type="button" className="link" onClick={() => view.set({ shapes: [line] })}>{name}</button>}</th><td className="num">{jobsText(jobs)}</td><td className="num">{shareText(jobs, total)}</td></tr>
              })}
            </tbody>
          </table></LongList>
          {beyond[pay] > 0 && <div className="more-values"><Value label="Beyond the map">{jobsText(beyond[pay])}</Value></div>}
        </Section>
      )}
    </>
  )
}
