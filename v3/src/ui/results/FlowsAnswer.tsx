// Where the residents of an area work, or where its workers live: how many stay inside, and the places with the most.
import type { ReactNode } from 'react'
import { jobsText, shareText } from '../../engines/flows.ts'
import { forgetBreaks } from '../../analyses/looks.ts'
import { payOf, PAYS, SHOWS, sideOf } from '../../project/flows.ts'
import type { CommuteFlows, FlowsResult } from '../../project/types.ts'
import { FigureName } from '../FigureName.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Value } from '../details/Value.tsx'
import { edit } from './fields.tsx'
import { flowFigures } from './figures.ts'
import { ZoneField } from './MicrotransitInputs.tsx'

const optionsOf = <T extends string>(names: Record<T, string>) => (Object.keys(names) as T[]).map((value) => ({ value, label: names[value] }))

export function FlowsSubject({ result }: { result: FlowsResult }): ReactNode {
  return (
    <>
      <SelectField label="Show" value={sideOf(result)} options={optionsOf(SHOWS)} onChange={(side) => edit('Set direction', result, (draft) => {
        if (side === 'home') draft.inputs.show = side
        else delete draft.inputs.show
        forgetBreaks(draft)
      })} />
      <ZoneField label="Area" value={result.inputs.areaId} onChange={(id) => edit('Set area', result, ({ inputs }) => { inputs.areaId = id })} />
      <SelectField label="Jobs" value={payOf(result)} options={optionsOf(PAYS)} onChange={(pay) => edit('Set jobs', result, (draft) => {
        if (pay === 'low') draft.inputs.pay = pay
        else delete draft.inputs.pay
        forgetBreaks(draft)
      })} />
    </>
  )
}

/** The rest are in the table. */
const MOST_PLACES = 6
export function FlowsAnswer({ result, output }: { result: FlowsResult; output: CommuteFlows }): ReactNode {
  if (!output.years.length) return null
  const [side, pay] = [sideOf(result), payOf(result)]
  const { [pay]: total, places, beyond } = output[side]
  const [inside, ...others] = flowFigures(result)
  const main = places.filter((place) => place[pay] > 0).sort((a, b) => b[pay] - a[pay]).slice(0, MOST_PLACES)
  return (
    <>
      <div className="c-section">
        <div className="headline"><span><FigureName label={inside!.label} /></span><strong className="num">{inside!.sides[0]!.text || '—'}</strong></div>
        {others.map(({ id, label, sides: [one] }) => one!.text && <Value key={id} label={label}>{one!.text}</Value>)}
      </div>
      {main.length > 0 && (
        <Section title={SHOWS[side]}>
          <table className="figures">
            <thead><tr><td>Main places</td><th scope="col">Jobs</th><th scope="col">Share</th></tr></thead>
            <tbody>
              {main.map(({ id, name, [pay]: jobs }) => <tr key={id}><th scope="row">{name}</th><td className="num">{jobsText(jobs)}</td><td className="num">{shareText(jobs, total)}</td></tr>)}
            </tbody>
          </table>
          {beyond[pay] > 0 && <div className="more-values"><Value label="Beyond the map">{jobsText(beyond[pay])}</Value></div>}
        </Section>
      )}
    </>
  )
}
