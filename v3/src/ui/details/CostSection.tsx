import type { DayType, Project } from '../../project/types.ts'
import { useProject } from '../hooks.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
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

/** What running transit routes costs, for the whole project. Nothing without a transit route. */
export function CostSection() {
  const { id, transitRoutes, study: { cost } } = useProject((project) => project)
  const hours = useField<Cost['hours']>('Set cost hours', [id], ({ study }) => study.cost.hours, ({ study }, _, value) => { study.cost.hours = value })
  if (!Object.keys(transitRoutes).length) return null
  return (
    <Section title="Cost">
      <Amount label="Rate per hour" unit="$" max={10_000} get={({ perHour }) => perHour} set={(draft, value) => { draft.perHour = value }} />
      <SelectField label="Rate covers" options={HOURS} {...hours} />
      {cost.hours === 'platform' && <Amount label="Deadhead" unit="%" max={200} get={({ deadheadPercent }) => deadheadPercent} set={(draft, value) => { draft.deadheadPercent = value }} />}
      {'minutes' in cost.layover && <Amount label="Layover" unit="min" max={120} get={({ layover }) => ('minutes' in layover ? layover.minutes : 0)} set={(draft, minutes) => { draft.layover = { minutes } }} />}
      {DAYS.map(({ day, label }) => <Amount key={day} label={label} unit="per year" max={366} get={({ days }) => days[day]} set={(draft, value) => { draft.days[day] = value }} />)}
    </Section>
  )
}
