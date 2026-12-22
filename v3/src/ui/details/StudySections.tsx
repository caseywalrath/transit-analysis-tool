// Settings of the whole project that decide what is counted around a place. Each shows only while it changes something.
import { hasSites, usesStreets } from '../../project/near.ts'
import type { Study } from '../../project/types.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useProject } from '../hooks.ts'
import { NearRow } from './NearSection.tsx'
import { useField } from './useField.ts'

type Walking = Study['walking']
type Census = Study['census']
/** Five-year surveys that use the census areas of 2020. */
const YEARS = [2024, 2023, 2022, 2021, 2020].map((year) => ({ value: String(year), label: String(year) }))
const LEVELS: { value: Census['level']; label: string }[] = [
  { value: 'blockGroup', label: 'Block groups' },
  { value: 'tract', label: 'Tracts' },
]
const PARTIAL: { value: Census['partial']; label: string }[] = [
  { value: 'residents', label: 'By residents' },
  { value: 'land', label: 'By land area' },
  { value: 'whole', label: 'Counted whole' },
]

type Pace = 'speedMph' | 'majorCrossingSec' | 'minorCrossingSec'
function WalkingRow({ id, label, unit, name, min, max, step }: { id: string; label: string; unit: string; name: Pace; min: number; max: number; step: number }) {
  const field = useField<number | null>(`Set ${label.toLowerCase()}`, [id], ({ study }) => study.walking[name], ({ study }, _, value) => { if (value !== null) (study.walking as Walking)[name] = value })
  return <NumberField label={label} unit={unit} min={min} max={max} step={step} {...field} />
}

export function StudySections() {
  const project = useProject((current) => current)
  const { id } = project
  const level = useField<Census['level']>('Set census areas', [id], ({ study }) => study.census.level, ({ study }, _, value) => { study.census.level = value })
  const year = useField('Set census year', [id], ({ study }) => String(study.census.year), ({ study }, _, value) => { study.census.year = Number(value) })
  const partial = useField<Census['partial']>('Set partly inside', [id], ({ study }) => study.census.partial, ({ study }, _, value) => { study.census.partial = value })
  if (!hasSites(project)) return null
  return (
    <>
      <Section title="Near">
        <NearRow ids={[id]} label="Sites" />
      </Section>
      {usesStreets(project) && (
        <Section title="Walking">
          <WalkingRow id={id} label="Speed" unit="mph" name="speedMph" min={1} max={6} step={0.1} />
          <WalkingRow id={id} label="Major crossing" unit="sec" name="majorCrossingSec" min={0} max={300} step={5} />
          <WalkingRow id={id} label="Minor crossing" unit="sec" name="minorCrossingSec" min={0} max={300} step={5} />
        </Section>
      )}
      <Section title="Census">
        <SelectField label="Areas" options={LEVELS} value={level.value} onChange={level.onChange} />
        <SelectField label="Year" options={YEARS} value={year.value} onChange={year.onChange} />
        <SelectField label="Partly inside" options={PARTIAL} value={partial.value} onChange={partial.onChange} />
      </Section>
    </>
  )
}
