// Which zone takes ADA trips on its vehicles, how many there are, and what the agency says about its paratransit.
import { setZone } from '../../project/studyAreas.ts'
import type { ComminglingResult } from '../../project/types.ts'
import { showNumber } from '../controls/number.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Section } from '../controls/Section.tsx'
import { SettingsRow } from '../details/SettingsSection.tsx'
import { useField } from '../details/useField.ts'
import { useProject } from '../hooks.ts'
import { edit } from './fields.tsx'
import { MicrotransitInputs, ResultService, ZoneField } from './MicrotransitInputs.tsx'
import { ParatransitView } from './ParatransitInputs.tsx'
import { agencySaid } from './paratransitRows.ts'

const tenths = (value: number) => Math.round(value * 10) / 10
export function ComminglingSubject({ result }: { result: ComminglingResult }) {
  const { id } = result
  const estimated = result.output?.estimated ?? null
  const trips = useField<number | null>('Set ADA trips', [id], ({ results }) => (results[id] as ComminglingResult | undefined)?.inputs.adaTrips ?? null, (draft, _, value) => {
    const { inputs } = draft.results[id] as ComminglingResult
    if (value === null) delete inputs.adaTrips
    else inputs.adaTrips = value
  })
  return (
    <>
      <ParatransitView result={result} />
      <ZoneField value={result.inputs.zones[0]} onChange={(zone) => edit('Set zone', result, (draft) => setZone(draft, zone))} />
      <ResultService result={result} />
      <NumberField label="Weekday ADA trips in zone" min={0} max={1000} decimals={1} optional {...(estimated !== null && { placeholder: `${showNumber(tenths(estimated))}, estimated` })} {...trips} />
    </>
  )
}
export function ComminglingInputs({ result }: { result: ComminglingResult }) {
  const project = useProject((current) => current)
  return (
    <MicrotransitInputs result={result}>
      <Section title="Agency data">
        {agencySaid(project.study).filter(({ name }) => ['trips', 'perRevenueHour', 'perHour', 'miles'].includes(name)).map(({ label, text }) => <SettingsRow key={label} label={label} section="paratransit">{text}</SettingsRow>)}
      </Section>
    </MicrotransitInputs>
  )
}
