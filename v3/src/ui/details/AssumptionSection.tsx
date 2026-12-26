// What the methods take as given, from project/assumptions.ts: fields in Settings, and the same rows in the Method of a result.
import { assume, assumed, ASSUMPTIONS, GROUPS, limitsNow, limitsOf, rowsIn, type AssumptionGroupId, type AssumptionId } from '../../project/assumptions.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import type { AnalysisKind } from '../../project/types.ts'
import { TipsContext } from '../controls/tips.ts'
import { useProject } from '../hooks.ts'
import { settingsTips } from '../tips.ts'
import { SettingsRow, SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'
import { assumedText } from './words.ts'

interface FieldProps { group: AssumptionGroupId; row: number; column: number; label: string; hideLabel?: boolean }
function AssumptionField({ group, row, column, ...labels }: FieldProps) {
  const project = useProject((current) => current)
  const id = GROUPS[group].rows[row]!.ids[column]!
  const { step, decimals, unit } = ASSUMPTIONS[id]
  const field = useField<number | null>(`Set ${GROUPS[group].rows[row]!.label.toLowerCase()}`, [project.id], ({ study }) => assumed(study, id), (draft, _, value) => { if (value !== null) assume(draft, id, value) })
  return <NumberField {...labels} {...limitsNow(project.study, GROUPS[group], row, column)} step={step} decimals={decimals} unit={unit} {...field} />
}
const gridOf = (columns: readonly string[]) => (columns.length === 2 ? 'times times-two' : 'times')

function TenMinuteField({ kind }: { kind: 'homes' | 'jobs' }) {
  const project = useProject((current) => current)
  const id = kind === 'homes' ? 'homes15' : 'jobs15'
  const field = useField<number | null>('Set 10-minute threshold', [project.id], ({ study }) => study.tenMinute?.[kind] ?? null, ({ study }, _, value) => {
    if (value !== null) study.tenMinute = { ...study.tenMinute, [kind]: value }
    else if (study.tenMinute) {
      delete study.tenMinute[kind]
      if (!Object.keys(study.tenMinute).length) delete study.tenMinute
    }
  })
  const label = kind === 'homes' ? 'households' : 'jobs'
  return <NumberField hideLabel optional label={`Every 10 min, ${label} per acre`} placeholder="Optional" min={assumed(project.study, id)} max={ASSUMPTIONS[id].max} {...field} />
}

export function AssumptionSection({ id }: { id: AssumptionGroupId }) {
  const { rows, columns } = GROUPS[id]
  const study = useProject((current) => current.study)
  return (
    <SettingsSection id={id}>
      {columns && (
        <div className="c-row columns" aria-hidden>
          <span />
          <div className={gridOf(columns)}>{columns.map((column) => <span key={column}>{column}</span>)}</div>
        </div>
      )}
      {id === 'supported' && (
        <Row label="Every 10 min">
          <div className={gridOf(columns!)}><TenMinuteField kind="homes" /><TenMinuteField kind="jobs" /></div>
        </Row>
      )}
      {rows.map(({ label, ids }, row) => (columns && ids.length > 1 ? (
        <Row key={label} label={label}>
          <div className={gridOf(columns)}>{ids.map((one, column) => <AssumptionField key={one} group={id} row={row} column={column} hideLabel label={`${label}, ${columns[column]!.toLowerCase()}`} />)}</div>
        </Row>
      ) : <AssumptionField key={label} group={id} row={row} column={0} label={label} />))}
      {id === 'supported' && study.tenMinute && limitsOf(study)[0]?.every !== 10 && <p>10-minute thresholds must exceed 15-minute thresholds</p>}
    </SettingsSection>
  )
}

/** Those that an analysis goes by. `instead` is for a result that takes one number for another. */
export function AssumptionRows({ id, kind, instead }: { id: AssumptionGroupId; kind: AnalysisKind; instead?: Partial<Record<AssumptionId, AssumptionId>> }) {
  const study = useProject((project) => project.study)
  const rows = rowsIn(id, kind)
  const first = id === 'supported' ? limitsOf(study)[0] : null
  return rows.length > 0 && (
    <Section title={GROUPS[id].title}>
      <TipsContext.Provider value={settingsTips(id)}>
      {first && <SettingsRow label="Every 10 min" section={id}>{first.every === 10 ? `${first.homes} households or ${first.jobs} jobs/acre` : 'Set local thresholds'}</SettingsRow>}
      {rows.map((row) => <SettingsRow key={row.label} label={row.label} section={id}>{assumedText(study, id, row, instead)}</SettingsRow>)}
      </TipsContext.Provider>
    </Section>
  )
}
