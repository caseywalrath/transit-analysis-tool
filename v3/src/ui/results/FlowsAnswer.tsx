// The commutes into a location or out of it: how many stay inside, and the places at the other end with the most.
import type { ReactNode } from 'react'
import { LongList, useRows } from './LongList.tsx'
import { jobsText, shareText } from '../../engines/flows.ts'
import { forgetBreaks } from '../../analyses/looks.ts'
import { arrowTo, hasTrips, isRidden, linesOf, MOST_ARROWS, payOf, ridesFor, sideOf, USUAL_ARROWS } from '../../project/flows.ts'
import type { CommuteFlows, FlowsResult, ReachByTransit } from '../../project/types.ts'
import { FigureName } from '../FigureName.tsx'
import { AmountField } from '../controls/AmountField.tsx'
import { ChoiceField } from '../controls/Choice.tsx'
import { Value } from '../details/Value.tsx'
import { DayField, edit, PeriodField, RoutesFields, setDay, transitOf } from './fields.tsx'
import { flowFigures } from './figures.ts'
import { ChosenPair, PairsSection, pointing } from './ConnectionsAnswer.tsx'
import { ENDS, PAY_CHOICES, SHOWN } from './flowWords.ts'
import { Inputs, WithinField } from './inputs.tsx'
import { LocationField, LocationsField, TransitField } from './LocationFields.tsx'
import { addPolygonTo } from './setupDraft.ts'
import { view } from '../../view.ts'

const chooseShow = (result: FlowsResult, show: FlowsShown) => edit('Set direction', result, (draft) => {
  const { inputs } = draft
  const [was, isBetween] = [inputs.show === 'connections', show === 'connections']
  if (show === 'work') delete inputs.show
  else inputs.show = show
  // Colors of areas do not suit arrows.
  if (was !== isBetween) delete draft.look
  // The locations go along.
  if (isBetween && !was) { if (!inputs.between?.length && inputs.areaId) inputs.between = [inputs.areaId]; delete inputs.areaId }
  if (was && !isBetween) { const [first] = inputs.between ?? []; if (first) inputs.areaId = first; delete inputs.between; delete inputs.split; delete inputs.city }
  // It starts with all commutes, since those by transit trip have to be calculated again.
  if (was !== isBetween) { inputs.lines = 'all'; delete inputs.transit }
  forgetBreaks(draft)
})
type FlowsShown = NonNullable<FlowsResult['inputs']['show']> | 'work'

export function FlowsSubject({ result }: { result: FlowsResult }): ReactNode {
  const { inputs: { areaId, between = [], split = [], lines, arrows }, id } = result
  const isBetween = result.inputs.show === 'connections'
  const isByTransit = hasTrips(result.inputs)
  return (
    <>
      <ChoiceField label="Commutes" look="icons" value={isBetween ? 'connections' : sideOf(result)} options={SHOWN} onChange={(show) => chooseShow(result, show)} />
      {isBetween
        ? <LocationsField between={between} split={split} onChange={(locations) => edit('Set locations', result, ({ inputs }) => { delete inputs.city; Object.assign(inputs, locations) })}
            onDraw={() => addPolygonTo(id, ({ results }, drawn) => { const { inputs } = results[id] as FlowsResult; inputs.between = [...new Set([...inputs.between ?? [], ...drawn])] })} />
        : <LocationField value={areaId} onChange={(area) => edit('Set location', result, ({ inputs }) => { inputs.areaId = area })} onDraw={() => addPolygonTo(id, ({ results }, [drawn]) => { (results[id] as FlowsResult).inputs.areaId = drawn! })} />}
      <TransitField value={lines ?? (isBetween ? undefined : 'all')} canChange={isBetween && result.inputs.transit?.network === 'compare'} onChange={(value) => edit('Set transit', result, (draft) => {
        const { inputs } = draft
        // Colors of one kind of arrow do not suit another.
        if (isBetween) delete draft.look
        if (value) inputs.lines = value
        else delete inputs.lines
        if (isRidden(inputs.lines)) inputs.transit ??= ridesFor(inputs)
      })} />
      {isByTransit && result.inputs.transit && <RoutesFields result={result} of={transitOf} canCompare={isBetween} />}
      {isByTransit && <WithinField result={result} />}
      <ChoiceField label="Pay" unit="a month" value={payOf(result)} options={PAY_CHOICES} onChange={(pay) => edit('Set pay', result, (draft) => {
        if (pay === 'low') draft.inputs.pay = pay
        else delete draft.inputs.pay
        forgetBreaks(draft)
      })} />
      <AmountField label="Arrows" numberLabel="Most arrows" min={0} max={MOST_ARROWS} from={0} to={MOST_ARROWS} step={1} decimals={0} value={arrows ?? USUAL_ARROWS} onChange={(value) => edit('Set arrows', result, ({ inputs }) => {
        if (value === null || value === USUAL_ARROWS) delete inputs.arrows
        else inputs.arrows = value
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
  return (
    <>
      <div className="c-section">
        <div className="headline"><span><FigureName label={inside!.label} /></span><strong className="num">{inside!.sides[0]!.text || '—'}</strong></div>
        {others.map(({ id, label, sides: [one] }) => one!.text && <Value key={id} label={label}>{one!.text}</Value>)}
      </div>
      {lines && <ChosenPair result={result} lines={lines} />}
      {lines && !lines.isPlain && <PairsSection id={result.id} lines={lines} />}
      {main.length > 0 && (
        <div className="c-section">
          <LongList count={ranked.length} few={FEW_PLACES} of="All places"><table className="figures">
            <thead><tr><th scope="col">{ENDS[side]}</th><th scope="col">Workers</th><th scope="col">{side === 'home' ? <FigureName label="Share of its workers" /> : 'Share'}</th></tr></thead>
            <tbody>
              {main.map(({ id, name, [pay]: count, workers }) => {
                const line = arrowTo(result, id)
                return (
                  <tr key={id} {...(line !== undefined && pointing(result.id, line))}>
                    <th scope="row">{line === undefined ? name : <button type="button" className="link" onClick={() => view.set({ shapes: [line] })}>{name}</button>}</th>
                    <td className="num">{jobsText(count)}</td><td className="num">{shareText(count, side === 'work' ? total : workers?.[pay] ?? 0) || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table></LongList>
          {beyond[pay] > 0 && <div className="more-values"><Value label="Beyond the map">{jobsText(beyond[pay])}</Value></div>}
        </div>
      )}
    </>
  )
}
