import type { DayType, Project } from '../../project/types.ts'
import { oneDecimal } from '../../format.ts'
import { useProject } from '../hooks.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'

type Cost = Project['study']['cost']
const HOURS: { value: Cost['hours']; label: string }[] = [
  { value: 'revenue', label: 'Revenue hours' },
  { value: 'platform', label: 'Platform hours' },
]
const DAYS: { day: DayType; label: string }[] = [
  { day: 'weekday', label: 'Weekdays' },
  { day: 'saturday', label: 'Saturdays' },
  { day: 'sunday', label: 'Sundays' },
]

interface AmountProps { label: string; unit?: string; max: number; get: (cost: Cost) => number; set: (cost: Cost, value: number) => void }
function Amount({ label, unit, max, get, set }: AmountProps) {
  const id = useProject((project) => project.id)
  const amount = useField<number | null>(label, [id], ({ study }) => get(study.cost), ({ study }, _, value) => { if (value !== null) set(study.cost, value) })
  return <NumberField label={label} unit={unit} min={0} max={max} {...amount} />
}

/** What running transit routes costs, for the whole project. */
export function CostSection() {
  const id = useProject((project) => project.id)
  const covers = useProject((project) => project.study.cost.hours)
  const hours = useField<Cost['hours']>('Set cost hours', [id], ({ study }) => study.cost.hours, ({ study }, _, value) => { study.cost.hours = value })
  return (
    <SettingsSection id="cost">
      <Amount label="Rate per hour" unit="$" max={10_000} get={({ perHour }) => perHour} set={(draft, value) => { draft.perHour = value }} />
      <SelectField label="Rate covers" options={HOURS} {...hours} />
      {covers === 'platform' && <Amount label="Deadhead" unit="% of platform hours" max={90} get={({ deadheadPercent }) => oneDecimal(deadheadPercent)} set={(draft, value) => { draft.deadheadPercent = oneDecimal(value) }} />}
      <Amount label="Layover" unit="% of revenue hours" max={90} get={({ layover }) => oneDecimal(layover.percent)} set={(draft, value) => { draft.layover = { percent: oneDecimal(value) } }} />
      <Amount label="Spare vehicles" unit="%" max={100} get={({ sparePercent }) => sparePercent} set={(draft, value) => { draft.sparePercent = value }} />
      {DAYS.map(({ day, label }) => <Amount key={day} label={label} unit="per year" max={366} get={({ days }) => days[day]} set={(draft, value) => { draft.days[day] = value }} />)}
    </SettingsSection>
  )
}
