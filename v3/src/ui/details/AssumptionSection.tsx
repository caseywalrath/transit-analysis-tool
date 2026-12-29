// What the methods take as given, from project/assumptions.ts: fields in Settings, and the same rows in the Method of a result.
import { useSyncExternalStore } from 'react'
import { RATINGS } from '../../engines/demand.ts'
import { assume, assumed, ASSUMPTIONS, GROUPS, limitsNow, offText, rowsIn, type AssumptionGroupId, type AssumptionId } from '../../project/assumptions.ts'
import { hasRoutes, hasTwoNetworks } from '../../project/routes.ts'
import { applySupportedSet, outOfOrder, SUPPORTED_SETS, supportedFrom, supportedSet, tunedNow, untuned } from '../../project/supportedSets.ts'
import { store } from '../../session.ts'
import { stopTuning, tuneTo, tuning } from '../../tuning.ts'
import { SourceLink } from '../add/SourceLink.tsx'
import { Button } from '../controls/Button.tsx'
import { Notice } from '../controls/Notice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useTooltip } from '../controls/Tooltip.tsx'
import type { AnalysisKind, NetworkName } from '../../project/types.ts'
import { TipsContext } from '../controls/tips.ts'
import { TUNE_TIP } from '../tips.ts'
import { useProject } from '../hooks.ts'
import { settingsTips } from '../tips.ts'
import { SettingsRow, SettingsSection } from './SettingsSection.tsx'
import { useField } from './useField.ts'
import { warnings } from '../warnings.ts'
import { assumedText } from './words.ts'

interface FieldProps { group: AssumptionGroupId; row: number; column: number; label: string; hideLabel?: boolean }
function AssumptionField({ group, row, column, ...labels }: FieldProps) {
  const project = useProject((current) => current)
  const id = GROUPS[group].rows[row]!.ids[column]!
  const { step, decimals, unit, off, max } = ASSUMPTIONS[id]
  const isOff = offText(project.study, id) !== null
  const field = useField<number | null>(`Set ${GROUPS[group].rows[row]!.label.toLowerCase()}`, [project.id], ({ study }) => (offText(study, id) ? null : assumed(study, id)), (draft, _, value) => { if (value !== null || off) assume(draft, id, value ?? max) })
  return <NumberField {...labels} {...limitsNow(project.study, GROUPS[group], row, column)} step={step} decimals={decimals} unit={isOff ? undefined : unit} optional={!!off} placeholder={off} {...field} />
}
const gridOf = (columns: readonly string[]) => (columns.length === 2 ? 'times times-two' : 'times')

/** Whose densities these are, and others to use instead. */
function SetField() {
  const study = useProject((current) => current.study)
  const set = tunedNow(study) ? null : supportedSet(study)
  const own = set ? null : supportedFrom(study)
  return (
    <>
      <SelectField
        label="Values from" value={own ? 'own' : set!.id} options={[...(own ? [{ value: 'own', label: own }] : []), ...SUPPORTED_SETS.map(({ id, name }) => ({ value: id, label: name }))]}
        onChange={(id) => { const next = SUPPORTED_SETS.find((one) => one.id === id); if (next) store.edit('Set supported service', (draft) => applySupportedSet(draft, next)) }}
      />
      {!own && <Row label="Source"><SourceLink name={set!.name} link={set!.link} /></Row>}
    </>
  )
}
/** What the densities lack, and the way to take them from a network. */
function Tuning() {
  const project = useProject((current) => current)
  const known = useSyncExternalStore(tuning.subscribe, tuning.get)
  const { working, problem } = known.of === project.id ? known : { working: null, problem: null }
  const [tuned, at] = [tunedNow(project.study), outOfOrder(project.study)]
  const isTwo = hasTwoNetworks(project)
  return (
    <>
      {tuned && untuned(tuned).map((i) => <Notice key={i} kind="warn" text={warnings.fewRoutes(RATINGS[i]!, tuned.routes[i]!)} />)}
      {at !== null && <Notice kind="warn" text={warnings.ratingOrder(RATINGS[at]!, RATINGS[at + 1]!)} />}
      {problem && <Notice kind="error" text={warnings.tuningFailed} action={{ label: 'Retry', onClick: () => void tuneTo(problem) }} />}
      {working ? <Progress label="Tuning to network" share={null} onStop={stopTuning} /> : hasRoutes(project) && (
        <div className="add-actions">{(isTwo ? ['existing', 'proposed'] as const : ['existing'] as const).map((network) => <TuneButton key={network} network={network} label={isTwo ? `Tune to ${network} network` : 'Tune to network'} />)}</div>
      )}
    </>
  )
}
const TuneButton = ({ network, label }: { network: NetworkName; label: string }) => <Button kind="quiet" {...useTooltip(TUNE_TIP)} onClick={() => void tuneTo(network)}>{label}</Button>

export function AssumptionSection({ id }: { id: AssumptionGroupId }) {
  const { rows, columns } = GROUPS[id]
  return (
    <SettingsSection id={id}>
      {id === 'supported' && <SetField />}
      {columns && (
        <div className="c-row columns" aria-hidden>
          <span />
          <div className={gridOf(columns)}>{columns.map((column) => <span key={column}>{column}</span>)}</div>
        </div>
      )}
      {rows.map(({ label, ids }, row) => (columns && ids.length > 1 ? (
        <Row key={label} label={label}>
          <div className={gridOf(columns)}>{ids.map((one, column) => <AssumptionField key={one} group={id} row={row} column={column} hideLabel label={`${label}, ${columns[column]!.toLowerCase()}`} />)}</div>
        </Row>
      ) : <AssumptionField key={label} group={id} row={row} column={0} label={label} />))}
      {id === 'supported' && <Tuning />}
    </SettingsSection>
  )
}

/** Those that an analysis goes by. `instead` is for a result that takes one number for another. */
export function AssumptionRows({ id, kind, instead }: { id: AssumptionGroupId; kind: AnalysisKind; instead?: Partial<Record<AssumptionId, AssumptionId>> }) {
  const study = useProject((project) => project.study)
  const rows = rowsIn(id, kind)
  return rows.length > 0 && (
    <Section title={GROUPS[id].title}>
      <TipsContext.Provider value={settingsTips(id)}>
      {rows.map((row) => <SettingsRow key={row.label} label={row.label} section={id}>{assumedText(study, id, row, instead)}</SettingsRow>)}
      </TipsContext.Provider>
    </Section>
  )
}
