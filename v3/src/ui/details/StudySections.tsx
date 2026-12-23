// Settings of the whole project that decide what is counted around a place.
import { STEP } from '../../engines/schedule.ts'
import type { Study } from '../../project/types.ts'
import { store } from '../../session.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useProject } from '../hooks.ts'
import { TimeField } from '../schedule/TimeField.tsx'
import { ForecastField } from './ForecastSection.tsx'
import { StudyNearRow } from './NearSection.tsx'
import { SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'

type Walking = Study['walking']
type Census = Study['census']
/** Five-year surveys that use the census areas of 2020. */
const YEARS = [2024, 2023, 2022, 2021, 2020].map((year) => ({ value: String(year), label: String(year) }))
export const LEVELS: { value: Census['level']; label: string }[] = [
  { value: 'blockGroup', label: 'Block groups' },
  { value: 'tract', label: 'Tracts' },
]
export const PARTIAL: { value: Census['partial']; label: string }[] = [
  { value: 'residents', label: 'By residents' },
  { value: 'land', label: 'By land area' },
  { value: 'whole', label: 'Counted whole' },
]

type Pace = 'speedMph' | 'majorCrossingSec' | 'minorCrossingSec'
function WalkingRow({ id, label, unit, name, min, max, step }: { id: string; label: string; unit: string; name: Pace; min: number; max: number; step: number }) {
  const field = useField<number | null>(`Set ${label.toLowerCase()}`, [id], ({ study }) => study.walking[name], ({ study }, _, value) => { if (value !== null) (study.walking as Walking)[name] = value })
  return <NumberField label={label} unit={unit} min={min} max={max} step={step} {...field} />
}

/** When each part of the day starts. The first one starts with the day. */
export function DayPartsSection() {
  const parts = useProject((project) => project.study.dayParts)
  const move = (at: number, minutes: number) => store.edit('Set part of the day', ({ study: { dayParts } }) => {
    dayParts[at]!.from = Math.min(Math.max(minutes, dayParts[at - 1]!.from + STEP), (dayParts[at + 1]?.from ?? 1440) - STEP)
  })
  return <SettingsSection id="dayParts">{parts.map(({ name, from }, at) => at > 0 && <TimeField key={name} label={name} value={from} onChange={(minutes) => move(at, minutes)} />)}</SettingsSection>
}

export const NearSettings = () => (
  <SettingsSection id="near">
    <StudyNearRow kind="point" label="Points" />
    <StudyNearRow kind="bus" label="Bus stops" />
    <StudyNearRow kind="rail" label="Rail stops" />
  </SettingsSection>
)

export function WalkingSection() {
  const id = useProject((project) => project.id)
  return (
    <SettingsSection id="walking">
      <WalkingRow id={id} label="Speed" unit="mph" name="speedMph" min={1} max={6} step={0.1} />
      <WalkingRow id={id} label="Major crossing" unit="sec" name="majorCrossingSec" min={0} max={300} step={5} />
      <WalkingRow id={id} label="Minor crossing" unit="sec" name="minorCrossingSec" min={0} max={300} step={5} />
    </SettingsSection>
  )
}

export function CensusSection() {
  const id = useProject((project) => project.id)
  const future = useProject((project) => project.study.future)
  const level = useField<Census['level']>('Set census areas', [id], ({ study }) => study.census.level, ({ study }, _, value) => { study.census.level = value })
  const year = useField('Set census year', [id], ({ study }) => String(study.census.year), ({ study }, _, value) => { study.census.year = Number(value) })
  const partial = useField<Census['partial']>('Set partly inside', [id], ({ study }) => study.census.partial, ({ study }, _, value) => { study.census.partial = value })
  return (
    <SettingsSection id="census">
      <SelectField label="Areas" options={LEVELS} value={level.value} onChange={level.onChange} />
      <SelectField label="Year" options={YEARS} value={year.value} onChange={year.onChange} />
      <SelectField label="Partly inside" options={PARTIAL} value={partial.value} onChange={partial.onChange} />
      <ForecastField value={future} onChange={(value) => store.edit('Set forecast', ({ study }) => { study.future = value })} />
    </SettingsSection>
  )
}
