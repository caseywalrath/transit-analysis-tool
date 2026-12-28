// What a result of Service Levels is about, and how it is worked out. It has who is near transit, or the streets that transit runs along,
// or some lines along them. The first is one kind of result and the others are another, with the same transit routes, area, measure, day and
// time.
import { Route, Users, Waypoints } from 'lucide-react'
import { middayOf } from '../../analyses/index.ts'
import { routesMeant } from '../../feeds.ts'
import { kindOfMode } from '../../project/near.ts'
import { METRICS, TARGET, targetFor } from '../../project/serviceLevels.ts'
import { isPath } from '../../project/shape.ts'
import type { CoverageResult, FrequencyResult, Id, NearRule, ServiceMetric } from '../../project/types.ts'
import { showAs } from '../../results.ts'
import { ChoiceField } from '../controls/Choice.tsx'
import { Picker } from '../controls/Picker.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { RuleRow } from '../details/NearSection.tsx'
import { ENTIRE_NETWORK } from '../details/words.ts'
import { useProject } from '../hooks.ts'
import { AddLine, AreaField, DayField, edit, optionsOf, ownRoutes, PartField, RoutesFields, setArea, setDay, setTime, YearField } from './fields.tsx'
import { Inputs, LEAST } from './inputs.tsx'
import { addLineTo } from './setupDraft.ts'

type ServiceResult = CoverageResult | FrequencyResult
const VIEWS = [{ value: 'people', label: 'People', icon: Users }, { value: 'streets', label: 'Streets', icon: Route }, { value: 'corridors', label: 'Corridors', icon: Waypoints }] as const
type View = (typeof VIEWS)[number]['value']
const viewOf = ({ kind, inputs }: ServiceResult): View => (kind === 'coverage' ? 'people' : (inputs as FrequencyResult['inputs']).lines ? 'corridors' : 'streets')
/** What only the other views have, for when it goes back. Undo has the rest. */
const before = new Map<Id, { people?: Pick<CoverageResult['inputs'], 'near' | 'future'>; streets?: Pick<FrequencyResult['inputs'], 'names'>; lines?: Id[] }>()
function showView(result: ServiceResult, view: View): void {
  const { id } = result
  const known = { ...before.get(id) }
  if (result.kind === 'coverage') {
    const { near, future, ...shared } = result.inputs
    before.set(id, { ...known, people: { ...(near && { near }), ...(future !== undefined && { future }) } })
    const own = known.streets ?? (shared.areaId ? { names: true } : {})
    return showAs(`Show ${view}`, result, 'frequency', (next) => { next.inputs = structuredClone({ ...shared, ...own, ...(view === 'corridors' && { lines: known.lines ?? [] }) }) })
  }
  const { names, lines, ...shared } = result.inputs
  before.set(id, { ...known, streets: names ? { names } : {}, ...(lines && { lines }) })
  if (view === 'people') return showAs('Show people', result, 'coverage', (next) => { next.inputs = structuredClone({ ...shared, ...known.people }) })
  edit(`Show ${view}`, result, ({ inputs }) => { if (view === 'corridors') inputs.lines = [...known.lines ?? []]; else delete inputs.lines })
}

const MEASURES = (Object.keys(METRICS) as ServiceMetric[]).map((value) => ({ value, label: METRICS[value] }))
/** A standard of the project may be another than the usual ones. */
const targetsWith = (target: number) => (LEAST.some(({ value }) => value === String(target)) ? LEAST.slice(1) : [...LEAST.slice(1), { value: String(target), label: String(target), full: `Every ${target} min or better` }].sort((a, b) => Number(a.value) - Number(b.value)))
export function ServiceSubject({ result }: { result: ServiceResult }) {
  const project = useProject((current) => current)
  const { metric = 'frequency', target = TARGET } = result.inputs
  const view = viewOf(result)
  return (
    <>
      <ChoiceField label="Show" look="icons" value={view} options={VIEWS} onChange={(next) => { if (next !== view) showView(result, next) }} />
      <RoutesFields result={result} of={ownRoutes} />
      {result.kind === 'frequency' && result.inputs.lines ? (
        <Picker label="Corridors" sections={optionsOf(project, (id) => isPath(project.features[id]))} chosen={result.inputs.lines} onChange={(next) => edit('Set corridors', result, ({ inputs }) => { inputs.lines = next as string[] })}
          beside={<AddLine onClick={() => addLineTo(result.id, ({ results }, drawn) => { const own = results[result.id]; if (own?.kind === 'frequency') own.inputs.lines = [...new Set([...own.inputs.lines ?? [], ...drawn])] })} />} />
      ) : <AreaField inputs={result.inputs} none={ENTIRE_NETWORK} onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />}
      <SelectField label="Measure" options={MEASURES} value={metric} onChange={(value) => edit('Set measure', result, ({ inputs }) => { if (value === 'frequency') delete inputs.metric; else inputs.metric = value; if (value === 'standard') inputs.target ??= targetFor(project.study) })} />
      {metric === 'standard' && <ChoiceField label="Target" unit="min" options={targetsWith(target)} value={String(target)} onChange={(value) => edit('Set target', result, ({ inputs }) => { inputs.target = Number(value) })} />}
    </>
  )
}

const KINDS = [{ kind: 'bus', label: 'Bus stops' }, { kind: 'rail', label: 'Rail stations' }] as const
const isSame = (a: NearRule, b: NearRule) => a.along === b.along && a.miles === b.miles && a.minutes === b.minutes
export function ServiceInputs({ result }: { result: ServiceResult }) {
  const project = useProject((current) => current)
  const { day, time, metric = 'frequency' } = result.inputs
  const near = result.kind === 'coverage' ? result.inputs.near : undefined
  const modes = new Set(result.kind === 'coverage' ? routesMeant(project, result.inputs).map(({ mode }) => kindOfMode(mode)) : [])
  const midday = middayOf(project.study)
  const isChanged = !!(day || near || time !== midday)
  return (
    <Inputs result={result} onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.day; if ('near' in inputs) delete inputs.near; inputs.time = midday }))}>
      {metric !== 'days' && <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />}
      {(metric === 'frequency' || metric === 'standard') && <PartField time={time} onChange={(value) => edit('Set time', result, ({ inputs }) => setTime(inputs, value))} />}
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
      {result.kind === 'coverage' ? <YearField result={result} />
        : !result.inputs.lines && <Switch label="Street names" checked={!!result.inputs.names} onChange={(on) => edit('Find street names', result, ({ inputs }) => { if (on) inputs.names = true; else delete inputs.names })} />}
    </Inputs>
  )
}
