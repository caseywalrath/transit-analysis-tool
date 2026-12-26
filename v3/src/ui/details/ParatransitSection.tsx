// What the agency says about its ADA paratransit today. What it leaves blank is the median of the whole country.
import { NATIONAL } from '../../engines/paratransit.ts'
import { USUAL_ADA } from '../../engines/serviceHours.ts'
import { agencyOf, MOST_PARATRANSIT_MILES, setAgency } from '../../project/paratransit.ts'
import type { AgencyParatransit } from '../../project/types.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { showNumber } from '../controls/number.ts'
import { useProject } from '../hooks.ts'
import { SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'

interface AgencyProps { name: keyof AgencyParatransit; label: string; unit?: string; min: number; max: number; step?: number; decimals: number; /** Shown while it is blank. Without one, it is never blank. */ usual?: string; plain?: boolean }
function AgencyField({ name, label, usual, ...rules }: AgencyProps) {
  const id = useProject((project) => project.id)
  const field = useField<number | null>(`Set ${label.toLowerCase()}`, [id], ({ study }) => (usual === undefined ? agencyOf(study)[name] : study.paratransit?.[name] ?? null), (draft, _, value) => setAgency(draft, name, value))
  return <NumberField label={label} {...rules} {...(usual !== undefined && { optional: true, placeholder: usual })} {...field} />
}
export const ParatransitSection = () => (
  <SettingsSection id="paratransit">
    <AgencyField name="trips" label="Trips per year" min={1} max={50_000_000} step={1000} decimals={0} usual="" />
    <AgencyField name="year" label="Year of trips" min={2000} max={2100} decimals={0} plain />
    <AgencyField name="perRevenueHour" label="Trips/rev hr" min={0.1} max={20} step={0.1} decimals={2} usual={showNumber(NATIONAL.perRevenueHour)} />
    <AgencyField name="perHour" label="Rate per hour" unit="$" min={1} max={10_000} decimals={2} usual={showNumber(NATIONAL.perHour)} />
    <AgencyField name="vehicles" label="Peak vehicles" min={1} max={10_000} decimals={0} usual="" />
    <AgencyField name="miles" label="Distance in use" unit="mi" min={USUAL_ADA.miles} max={MOST_PARATRANSIT_MILES} step={0.25} decimals={2} />
  </SettingsSection>
)
