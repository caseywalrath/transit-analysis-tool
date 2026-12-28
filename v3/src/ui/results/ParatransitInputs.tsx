// What a paratransit result is about, what the agency says about itself, and how the estimate is made.
import { USUAL_ADA } from '../../engines/serviceHours.ts'
import { agencyOf, MOST_PARATRANSIT_MILES, yearOf } from '../../project/paratransit.ts'
import type { ComminglingResult, ParatransitResult, Study } from '../../project/types.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Section } from '../controls/Section.tsx'
import { Switch } from '../controls/Switch.tsx'
import { SettingsRow } from '../details/SettingsSection.tsx'
import { useField } from '../details/useField.ts'
import { useProject } from '../hooks.ts'
import { edit, ownRoutes, RoutesFields, YearField } from './fields.tsx'
import { AdaRules, hasAdaRules, Inputs, resetAdaRules, useAdaNumber } from './inputs.tsx'
import { agencySaid } from './paratransitRows.ts'

export function ParatransitSubject({ result }: { result: ParatransitResult }) {
  // Without another one, that of today, whatever it is.
  const miles = useAdaNumber('Set distance', result, 'miles', ({ study }) => agencyOf(study).miles)
  return (
    <>
      <RoutesFields result={result} of={ownRoutes} canCompare={false} />
      <AmountField label="Distance" numberLabel="Distance in miles" unit="mi" min={USUAL_ADA.miles} max={MOST_PARATRANSIT_MILES} from={USUAL_ADA.miles} to={3} step={0.25} decimals={2} {...miles} />
    </>
  )
}
export function ParatransitInputs({ result }: { result: ParatransitResult }) {
  const project = useProject((current) => current)
  const { growth, year, keepsRiders } = result.inputs
  const isChanged = hasAdaRules(result) || growth !== undefined || year !== undefined || !!keepsRiders
  return (
    <>
      <Section title="Agency data">
        {agencySaid(project.study).map(({ label, text }) => <SettingsRow key={label} label={label} section="paratransit">{text}</SettingsRow>)}
      </Section>
      <Inputs result={result} onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { resetAdaRules(inputs); delete inputs.growth; delete inputs.year; delete inputs.keepsRiders }))}>
        <AdaRules result={result} />
        <GrowthFields result={result} />
        <Switch label="Keep current riders" checked={!!keepsRiders} onChange={(checked) => edit('Keep current riders', result, ({ inputs }) => { if (checked) inputs.keepsRiders = true; else delete inputs.keepsRiders })} />
        <YearField result={result} />
      </Inputs>
    </>
  )
}
type Growing = ParatransitResult | ComminglingResult
/** From the year that the agency's trips were counted in to another one. */
export function GrowthFields({ result }: { result: Growing }) {
  return (
    <>
      <OwnNumber result={result} name="growth" usual={() => 0} label="Growth per year" unit="%" min={-20} max={20} step={0.5} decimals={1} />
      <OwnNumber result={result} name="year" usual={(study) => yearOf({}, study)} label="Year" min={2000} max={2100} decimals={0} plain />
    </>
  )
}
interface OwnProps { result: Growing; name: 'growth' | 'year'; usual: (study: Study) => number; label: string; unit?: string; min: number; max: number; step?: number; decimals: number; plain?: boolean }
function OwnNumber({ result: { id }, name, usual, label, ...rules }: OwnProps) {
  const field = useField<number | null>(`Set ${label.toLowerCase()}`, [id], ({ results, study }) => (results[id] as Growing | undefined)?.inputs[name] ?? usual(study), (draft, _, value) => {
    const { inputs } = draft.results[id] as Growing
    if (value === usual(draft.study)) delete inputs[name]
    else if (value !== null) inputs[name] = value
  })
  return <NumberField label={label} {...rules} {...field} />
}
