// What each analysis is about. Everything else comes from the project's settings.
import { useRef, useState, type ReactNode } from 'react'
import { isPlace, routesIn } from '../../analyses/index.ts'
import type { DayType } from '../../engines/schedule.ts'
import { usualRule } from '../../project/around.ts'
import { nameOf } from '../../project/items.ts'
import { sections as listSections, type Row as ListRow } from '../../project/list.ts'
import { kindOfMode, nearOf } from '../../project/near.ts'
import type { AreaProfileResult, CoverageResult, Id, NearRule, Project, ReachResult, Result } from '../../project/types.ts'
import { store } from '../../session.ts'
import { Button } from '../controls/Button.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Picker, type PickerOption } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { RuleRow } from '../details/NearSection.tsx'
import { useField } from '../details/useField.ts'
import { useProject } from '../hooks.ts'
import { Mark } from '../list/Mark.tsx'

const TITLES = { results: 'Results', transitRoutes: 'Transit routes', features: 'Features', layers: 'Layers' }
/** The things of the list that pass, in its sections and groups. */
function optionsOf(project: Project, test: (id: Id) => boolean): { title: string; options: PickerOption[] }[] {
  const option = ({ id, kind, item }: ListRow, isMember: boolean): PickerOption => ({ id, label: nameOf(item), mark: <Mark kind={kind} item={item} />, isMember })
  return listSections(project).flatMap(({ id, rows }) => {
    const options = rows.flatMap((row): PickerOption[] => {
      if (!row.members) return test(row.id) ? [option(row, false)] : []
      const members = row.members.filter((one) => test(one.id))
      return members.length ? [{ id: row.id, label: row.item.name, members: members.map((one) => one.id) }, ...members.map((one) => option(one, true))] : []
    })
    return options.length ? [{ title: TITLES[id], options }] : []
  })
}

/** The same, with those that transit routes use, which the list leaves out. */
function withUsed(project: Project, test: (id: Id) => boolean) {
  const listed = optionsOf(project, test)
  const known = new Set(listed.flatMap(({ options }) => options.map(({ id }) => id)))
  const used = project.order.filter((id) => project.features[id] && test(id) && !known.has(id))
  const section = (title: string, isIn: (id: Id) => boolean) => {
    const options = used.filter(isIn).map((id): PickerOption => ({ id, label: project.features[id]!.name, mark: <Mark kind="feature" item={project.features[id]!} /> }))
    return options.length ? [{ title, options }] : []
  }
  const isPoint = (id: Id) => project.features[id]!.type === 'point'
  return [...listed, ...section('Stops', isPoint), ...section('Lines', (id) => !isPoint(id))]
}

const edit = <R extends Result>(label: string, { id }: R, change: (result: R, draft: Project) => void) =>
  store.edit(label, (draft) => { if (draft.results[id]) change(draft.results[id] as unknown as R, draft) })
const Inputs = ({ onReset, children }: { onReset: (() => void) | false; children: ReactNode }) => (
  <Section title="Inputs" actions={onReset && <Button kind="quiet" onClick={onReset}>Reset</Button>}>{children}</Section>
)
const isSame = (a: NearRule, b: NearRule) => a.along === b.along && a.miles === b.miles && a.minutes === b.minutes

export function ProfileInputs({ result }: { result: AreaProfileResult }) {
  const project = useProject((current) => current)
  const { ids, near } = result.inputs
  const measured = ids.filter((id) => isPlace(project, id) && project.features[id]?.type !== 'polygon')
  const usual = (current: Project, id: Id): NearRule => {
    const [route, feature] = [current.transitRoutes[id], current.features[id]]
    return feature?.type === 'point' ? nearOf(current, id) : usualRule(current)(route ? kindOfMode(route.mode) : 'point')
  }
  return (
    <Inputs onReset={!!near && (() => edit('Reset distance', result, ({ inputs }) => { delete inputs.near }))}>
      <Picker label="Around" sections={withUsed(project, (id) => isPlace(project, id))} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen as string[] })} />
      {measured.length > 0 && (
        <RuleRow
          label="Within"
          ids={measured}
          get={(current, id) => (current.results[result.id] as AreaProfileResult | undefined)?.inputs.near ?? usual(current, id)}
          set={(draft, _, rule) => { (draft.results[result.id] as AreaProfileResult).inputs.near = rule }}
        />
      )}
    </Inputs>
  )
}

const DAYS: { value: DayType; label: string }[] = [
  { value: 'weekday', label: 'Weekday' },
  { value: 'saturday', label: 'Saturday' },
  { value: 'sunday', label: 'Sunday' },
]
const KINDS = [{ kind: 'bus', label: 'Bus stops' }, { kind: 'rail', label: 'Rail stops' }] as const
/** The value for the project's own study area. No polygon can have it. */
const STUDY = ''

export function CoverageInputs({ result }: { result: CoverageResult }) {
  const project = useProject((current) => current)
  const { study } = project
  const { routes, areaId, day, near } = result.inputs
  const frequent = useField<number | null>('Set frequent', [result.id], ({ results }, id) => (results[id] as CoverageResult).inputs.frequentMin, ({ results }, id, value) => { if (value) (results[id] as CoverageResult).inputs.frequentMin = value })
  const areas = project.order.flatMap((id) => { const feature = project.features[id]; return feature?.type === 'polygon' && id !== study.areaId ? [feature] : [] })
  const modes = new Set(routesIn(project, result).map(({ mode }) => kindOfMode(mode)))
  const isChanged = !!(areaId || day || near)
  return (
    <Inputs onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.areaId; delete inputs.day; delete inputs.near }))}>
      <Picker label="Transit routes" withAll sections={optionsOf(project, (id) => id in project.transitRoutes)} chosen={routes} onChange={(chosen) => edit('Set transit routes', result, ({ inputs }) => { inputs.routes = chosen })} />
      <SelectField
        label="Area"
        value={areaId ?? STUDY}
        options={[{ value: STUDY, label: study.areaId ? project.features[study.areaId]!.name : 'None' }, ...areas.map(({ id, name }) => ({ value: id, label: name }))]}
        onChange={(value) => edit('Set area', result, ({ inputs }) => { if (value === STUDY) delete inputs.areaId; else inputs.areaId = value })}
      />
      <SelectField label="Day" value={day ?? study.day} options={DAYS} onChange={(value) => edit('Set day', result, ({ inputs }) => { if (value === study.day) delete inputs.day; else inputs.day = value })} />
      <NumberField label="Frequent" unit="min" min={1} max={120} step={1} decimals={0} {...frequent} />
      {KINDS.filter(({ kind }) => modes.has(kind)).map(({ kind, label }) => (
        <RuleRow
          key={kind}
          label={label}
          ids={[result.id]}
          get={({ results, study: { near: usual } }, id) => (results[id] as CoverageResult | undefined)?.inputs.near?.[kind] ?? usual[kind]}
          set={(draft, id, rule) => {
            const { inputs } = draft.results[id] as CoverageResult
            const next = { ...inputs.near, [kind]: rule }
            if (isSame(rule, draft.study.near[kind])) delete next[kind]
            if (Object.keys(next).length) inputs.near = next
            else delete inputs.near
          }}
        />
      ))}
    </Inputs>
  )
}

const TIMES = [0, 1, 2]
export function ReachInputs({ result }: { result: ReachResult }) {
  const project = useProject((current) => current)
  const { ids, minutes } = result.inputs
  const sections = withUsed(project, (id) => project.features[id]?.type === 'point')
  return (
    <Inputs onReset={false}>
      <Picker label="From" sections={sections} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen as string[] })} />
      <Row label="Minutes">
        <div className="times">
          {TIMES.map((at) => <TimeField key={at} result={result} at={at} value={minutes[at] ?? null} />)}
        </div>
      </Row>
    </Inputs>
  )
}
/** One of up to three times. An emptied one goes once the field is left, so that the others keep their places while typing. */
function TimeField({ result, at, value }: { result: ReachResult; at: number; value: number | null }) {
  const names = ['First time', 'Second time', 'Third time']
  const isEmptied = useRef(false)
  /** A new one counts once the field is left: before, 15 would first be 1. */
  const [added, setAdded] = useState<number | null>(null)
  const change = (next: number | null) => {
    if (value === null) return setAdded(next)
    isEmptied.current = next === null
    if (next !== null) edit('Set minutes', result, ({ inputs }) => { inputs.minutes[at] = next })
  }
  const end = () => {
    if (value === null && added !== null) edit('Set minutes', result, ({ inputs }) => { inputs.minutes.push(added) })
    setAdded(null)
    if (isEmptied.current && value !== null) edit('Set minutes', result, ({ inputs }) => { inputs.minutes.splice(at, 1) })
    isEmptied.current = false
    store.endGesture()
  }
  return <NumberField label={names[at]!} hideLabel min={1} max={60} step={5} decimals={0} optional value={value ?? added} onChange={change} onStart={() => store.beginGesture('Set minutes')} onEnd={end} onCancel={() => { setAdded(null); store.cancelGesture() }} />
}
