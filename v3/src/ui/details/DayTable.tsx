// Figures by type of day, and the riders someone counted.
import type { ReactNode } from 'react'
import { ridersOf, setRiders } from '../../project/riders.ts'
import type { DayType, RouteKey, StopKey } from '../../project/types.ts'
import { DAY_NAMES, DAYS } from '../days.ts'
import { MIXED } from '../controls/mixed.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Section } from '../controls/Section.tsx'
import { useField } from './useField.ts'

export interface DayRow { label: string; cell: (day: DayType) => ReactNode }
export const DayTable = ({ rows }: { rows: DayRow[] }) => (
  <table className="figures by-day">
    <thead><tr><td />{DAYS.map(({ value, label }) => <th key={value} scope="col">{label}</th>)}</tr></thead>
    <tbody>
      {rows.map(({ label, cell }) => (
        <tr key={label}>
          <th scope="row">{label}</th>
          {DAYS.map(({ value }) => <td key={value} className="num">{cell(value)}</td>)}
        </tr>
      ))}
    </tbody>
  </table>
)

function RidersField({ day, name, of }: { day: DayType; name: string; of: RouteKey | StopKey }) {
  const riders = useField<number | null>('Set riders', [of], (project, key) => ridersOf(project, key)?.[day] ?? null, (draft, key, value) => setRiders(draft, key, day, value))
  return <NumberField label={`${name} boardings/day`} hideLabel optional min={0} max={10_000_000} step={10} {...riders} value={riders.value === MIXED ? null : riders.value} />
}
/** Average boardings of a transit route or stop, typed in. */
export const ridersRow = (of: RouteKey | StopKey, label = 'Boardings'): DayRow => ({ label, cell: (day) => <RidersField day={day} name={DAY_NAMES[day]} of={of} /> })

export const RidersSection = ({ of }: { of: RouteKey | StopKey }) => <Section title="Average daily boardings"><DayTable rows={[ridersRow(of, '')]} /></Section>
