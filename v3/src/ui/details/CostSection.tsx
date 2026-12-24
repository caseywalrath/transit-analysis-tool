import type { DayType, Project } from '../../project/types.ts'
import { layoverText, oneDecimal } from '../../format.ts'
import { useProject } from '../hooks.ts'
import { showNumber } from '../controls/number.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'
import { Value } from './Value.tsx'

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
  // Its rate, its shares and its days are changed in the costing tool.
  const linked = useProject(({ costing }) => costing?.cost)
  const hours = useField<Cost['hours']>('Set cost hours', [id], ({ study }) => study.cost.hours, ({ study }, _, value) => { study.cost.hours = value })
  return (
    <SettingsSection id="cost">
      {linked ? <Value label="Rate per hour">{`$${linked.perHour.toFixed(2)}`}</Value> : <Amount label="Rate per hour" unit="$" max={10_000} get={({ perHour }) => perHour} set={(draft, value) => { draft.perHour = value }} />}
      {!linked && <SelectField label="Rate covers" options={HOURS} {...hours} />}
      {covers === 'platform' && <Amount label="Deadhead" unit="% of platform hours" max={90} get={({ deadheadPercent }) => oneDecimal(deadheadPercent)} set={(draft, value) => { draft.deadheadPercent = oneDecimal(value) }} />}
      {typeof linked?.layoverPercent === 'number'
        ? <Value label="Layover">{layoverText({ layover: { percent: linked.layoverPercent } })}</Value>
        : <Amount label="Layover" unit="% of revenue hours" max={90} get={({ layover }) => oneDecimal(layover.percent)} set={(draft, value) => { draft.layover = { percent: oneDecimal(value) } }} />}
      <Amount label="Spare vehicles" unit="%" max={100} get={({ sparePercent }) => sparePercent} set={(draft, value) => { draft.sparePercent = value }} />
      {DAYS.map(({ day, label }) => (linked ? <Value key={day} label={label}>{`${showNumber(linked.days[day])} per year`}</Value> : <Amount key={day} label={label} unit="per year" max={366} get={({ days }) => days[day]} set={(draft, value) => { draft.days[day] = value }} />))}
    </SettingsSection>
  )
}
