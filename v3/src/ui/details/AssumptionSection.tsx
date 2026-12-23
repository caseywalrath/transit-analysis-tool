// What the methods take as given, from project/assumptions.ts: fields in Settings, and the same rows in the Method of a result.
import { assume, assumed, ASSUMPTIONS, GROUPS, limitsNow, rowsIn, type AssumptionGroupId, type AssumptionId } from '../../project/assumptions.ts'
import { showNumber } from '../controls/number.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import type { AnalysisKind } from '../../project/types.ts'
import { useProject } from '../hooks.ts'
import { SettingsRow, SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'

interface FieldProps { group: AssumptionGroupId; row: number; column: number; label: string; hideLabel?: boolean }
function AssumptionField({ group, row, column, ...labels }: FieldProps) {
  const project = useProject((current) => current)
  const id = GROUPS[group].rows[row]!.ids[column]!
  const { step, decimals, unit } = ASSUMPTIONS[id]
  const field = useField<number | null>(`Set ${GROUPS[group].rows[row]!.label.toLowerCase()}`, [project.id], ({ study }) => assumed(study, id), (draft, _, value) => { if (value !== null) assume(draft, id, value) })
  return <NumberField {...labels} {...limitsNow(project.study, GROUPS[group], row, column)} step={step} decimals={decimals} unit={unit} {...field} />
}
const gridOf = (columns: readonly string[]) => (columns.length === 2 ? 'times times-two' : 'times')

export function AssumptionSection({ id }: { id: AssumptionGroupId }) {
  const { rows, columns } = GROUPS[id]
  return (
    <SettingsSection id={id}>
      {columns && (
        <div className="c-row columns" aria-hidden>
          <span />
          <div className={gridOf(columns)}>{columns.map((column) => <span key={column}>{column}</span>)}</div>
        </div>
      )}
      {rows.map(({ label, ids }, row) => (columns ? (
        <Row key={label} label={label}>
          <div className={gridOf(columns)}>{ids.map((one, column) => <AssumptionField key={one} group={id} row={row} column={column} hideLabel label={`${label}, ${columns[column]!.toLowerCase()}`} />)}</div>
        </Row>
      ) : <AssumptionField key={label} group={id} row={row} column={0} label={label} />))}
    </SettingsSection>
  )
}

const said = (value: number) => showNumber(value).replace('-', '−')
/** A row in words, from its numbers as Settings has them. */
const IN_WORDS: Record<AssumptionGroupId, (numbers: string[], unit?: string) => string> = {
  riding: ([number], unit) => (unit === 'min' ? `${number} min or the walk` : `${number}${unit ? ` ${unit}` : ''} at most`),
  supported: ([homes, jobs]) => `${homes} households or ${jobs} jobs per acre`,
  elasticity: ([low, middle, high]) => `${middle} (${low} to ${high})`,
}
/** Those that an analysis goes by. `instead` is for a result that takes one number for another. */
export function AssumptionRows({ id, kind, instead }: { id: AssumptionGroupId; kind: AnalysisKind; instead?: Partial<Record<AssumptionId, AssumptionId>> }) {
  const study = useProject((project) => project.study)
  const rows = rowsIn(id, kind)
  return rows.length > 0 && (
    <Section title={GROUPS[id].title}>
      {rows.map(({ label, ids }) => <SettingsRow key={label} label={label} section={id}>{IN_WORDS[id](ids.map((one) => said(assumed(study, instead?.[one] ?? one))), ASSUMPTIONS[ids[0]!].unit)}</SettingsRow>)}
    </Section>
  )
}
