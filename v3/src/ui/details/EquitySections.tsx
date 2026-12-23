// The policy of the agency about who bears a change, and which changes of transit routes are major.
import type { EquityLimit } from '../../engines/serviceEquity.ts'
import { LIMITS, LOW_INCOME, policyOf, setPolicy } from '../../project/equity.ts'
import type { Study } from '../../project/types.ts'
import { store } from '../../session.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Row } from '../controls/Row.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { useProject } from '../hooks.ts'
import { SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'

const KINDS: { value: EquityLimit['kind']; label: string }[] = [{ value: 'points', label: 'points' }, { value: 'ratio', label: 'ratio' }]
const INCOMES = (Object.keys(LOW_INCOME) as Study['lowIncome'][]).map((value) => ({ value, label: LOW_INCOME[value] }))
const RULES = [{ rule: 'miles', label: 'Route miles' }, { rule: 'hours', label: 'Revenue hours' }, { rule: 'span', label: 'Span' }] as const

function RuleField({ rule, label }: (typeof RULES)[number]) {
  const id = useProject((project) => project.id)
  const field = useField<number | null>('Set major change', [id], ({ study }) => policyOf(study).major[rule], (draft, _, value) => setPolicy(draft, ({ major }) => { major[rule] = value }))
  return <NumberField label={label} unit="%" min={1} max={100} step={5} decimals={0} optional {...field} />
}
export function EquitySections() {
  const id = useProject((project) => project.id)
  const { limit, major } = useProject((project) => policyOf(project.study))
  const value = useField<number | null>('Set limit', [id], ({ study }) => policyOf(study).limit.value, (draft, _, next) => { if (next !== null) setPolicy(draft, (policy) => { policy.limit.value = next }) })
  const lowIncome = useField<Study['lowIncome']>('Set low-income', [id], ({ study }) => study.lowIncome, ({ study }, _, next) => { study.lowIncome = next })
  return (
    <>
      <SettingsSection id="equity">
        <Row label="Limit">
          <div className="times times-two">
            <NumberField label="Limit" hideLabel min={0} max={limit.kind === 'points' ? 100 : 1} step={limit.kind === 'points' ? 1 : 0.05} decimals={limit.kind === 'points' ? undefined : 2} {...value} />
            <SelectField label="Kind of limit" hideLabel options={KINDS} value={limit.kind} onChange={(kind) => store.edit('Set limit', (draft) => setPolicy(draft, (policy) => { policy.limit = { kind, value: LIMITS[kind] } }))} />
          </div>
        </Row>
        <SelectField label="Low-income" options={INCOMES} {...lowIncome} />
      </SettingsSection>
      <SettingsSection id="major">
        {RULES.map((one) => <RuleField key={one.rule} {...one} />)}
        <Switch label="New or discontinued" checked={major.whole} onChange={(whole) => store.edit('Set major change', (draft) => setPolicy(draft, (policy) => { policy.major.whole = whole }))} />
      </SettingsSection>
    </>
  )
}
