// What each analysis is about, which comes first, and how it is worked out. Everything else comes from the project's settings.
import { BusFront, Footprints } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { isPlace, isStop, middayOf } from '../../analyses/index.ts'
import { MOST_ADA_MILES, USUAL_ADA } from '../../engines/serviceHours.ts'
import { canMapCount } from '../../engines/profile.ts'
import { forgetBreaks, shadeBy } from '../../analyses/looks.ts'
import { FAR_FT, farOf, STOP_SHADES } from '../../analyses/stopShades.ts'
import { PLACE_FT } from '../../engines/transfers.ts'
import { placeFtOf } from '../../project/transfers.ts'
import { Segmented } from '../controls/Segmented.tsx'
import { METRICS, TARGET, targetFor } from '../../project/serviceLevels.ts'
import { dollars, layoverText } from '../../format.ts'
import { routeShown, routesMeant, stopsServed, withPairs } from '../../feeds.ts'
import { USUAL_MINUTES } from '../../project/flows.ts'
import { usualRule } from '../../project/around.ts'
import { limitText, LOW_INCOME, policyOf } from '../../project/equity.ts'
import { yearsAhead } from '../../project/forecast.ts'
import { kindOfMode, nearOf } from '../../project/near.ts'
import { hasStops } from '../../project/network.ts'
import { feedKey, hasRoutes, networkMeant } from '../../project/routes.ts'
import { mostMinutes, setTravel, travelOf, type Travel } from '../../project/travelshed.ts'
import type { AdaAreaResult, AreaProfileResult, CostResult, CoverageResult, DemandResult, EquityResult, FlowsResult, FrequencyResult, Id, NearRule, ParatransitResult, Project, ReachResult, Result, RidershipResult, RouteReachResult, StopsResult, TimesMeasure, TimesResult } from '../../project/types.ts'
import { isFrozen } from '../../results.ts'
import { store } from '../../session.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { Button } from '../controls/Button.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { ChoiceField, TogglesField } from '../controls/Choice.tsx'
import { Picker } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { ADA_BASIS } from '../details/ada.ts'
import { RuleRow } from '../details/NearSection.tsx'
import { SettingsRow } from '../details/SettingsSection.tsx'
import { Value } from '../details/Value.tsx'
import { useField } from '../details/useField.ts'
import { costFrom } from '../costWords.ts'
import { settingsText } from '../print/said.ts'
import { useProject } from '../hooks.ts'
import { AROUND } from '../details/words.ts'
import { GeographyFields, GeographySettings } from './Geography.tsx'
import { isPath } from '../../project/shape.ts'
import { addLineTo, addPointTo } from './setupDraft.ts'
import { AddLine, AddPoint, AreaField, DayField, edit, onlyThose, optionsOf, ownRoutes, PartField, PeriodField, PlacesPicker, RoutesFields, RoutesPicker, setArea, setDay, setTime, transitOf, useFeedOptions, withUnlisted, withUsed, YearField } from './fields.tsx'

/** Folded, it still says what the figures go by. One that is locked can be read, not changed. */
export function Inputs({ result, onReset = false, children }: { result: Result; onReset?: (() => void) | false; children: ReactNode }) {
  const summary = useProject((project) => settingsText(project, result))
  const isFixed = isFrozen(result)
  return (
    <Section title="Analysis settings" collapsed summary={summary} actions={onReset && !isFixed && <Button kind="quiet" onClick={onReset}>Reset</Button>}>
      <fieldset className="plain" disabled={isFixed}>{children}</fieldset>
    </Section>
  )
}
const isSame = (a: NearRule, b: NearRule) => a.along === b.along && a.miles === b.miles && a.minutes === b.minutes

/** Of a transit route. */
const STARTS = [{ value: 'stops', label: 'Stops' }, { value: 'line', label: 'Whole line' }] as const
export const PERIODS = [{ value: 'latest', label: 'Latest' }, { value: 'over', label: 'Over time' }] as { value: 'latest' | 'over'; label: string }[]
export function ProfileSubject({ result }: { result: AreaProfileResult }) {
  const project = useProject((current) => current)
  const selected = result.shade.replace(/Count$/, '')
  return <>
    <PlacesPicker label="Around" withRoutes sections={withUsed(project, (id) => isPlace(project, id))} chosen={result.inputs.ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} />
    <Row label="Period">
      <Segmented label="Period" value={result.inputs.overTime ? 'over' : 'latest'} options={PERIODS}
        onChange={(value) => edit('Set period', result, ({ inputs }) => { if (value === 'over') inputs.overTime = true; else delete inputs.overTime })} />
    </Row>
    {result.output && canMapCount(result.output, selected) && <Row label="Map units">
      <Segmented label="Map units" value={selected === result.shade ? 'percent' : 'count'} options={[{ value: 'percent', label: 'Percent' }, { value: 'count', label: 'Number' }]}
        onChange={unit => edit('Color map', result, own => shadeBy(own, unit === 'count' ? selected + 'Count' : selected))} />
    </Row>}
  </>
}
export function ProfileInputs({ result }: { result: AreaProfileResult }) {
  const project = useProject((current) => current)
  const { ids, near, whole } = result.inputs
  const hasLines = ids.some((id) => (feedKey(id) ? feedKey(id)!.kind === 'route' : !!project.transitRoutes[id] && hasStops(project.transitRoutes[id])))
  const measured = ids.filter((id) => isPlace(project, id) && project.features[id]?.type !== 'polygon')
  const usual = (current: Project, id: Id): NearRule => {
    if (current.features[id]) return nearOf(current, id)
    const route = routeShown(current, id)
    return usualRule(current)(route ? kindOfMode(route.mode) : feedKey(id) ? 'bus' : 'point')
  }
  const hasYear = !result.inputs.overTime && yearsAhead(project).length > 0
  if (!measured.length && !hasYear) return null
  return (
    <Inputs result={result} onReset={!!near && (() => edit('Reset distance', result, ({ inputs }) => { delete inputs.near }))}>
      {hasLines && (
        <ChoiceField label="From" value={whole ? 'line' : 'stops'} options={[...STARTS]} onChange={(value) => edit('Set inputs', result, ({ inputs }) => { if (value === 'line') inputs.whole = true; else delete inputs.whole })} />
      )}
      {measured.length > 0 && (
        <RuleRow
          label="Within"
          ids={measured}
          get={(current, id) => (current.results[result.id] as AreaProfileResult | undefined)?.inputs.near ?? usual(current, id)}
          set={(draft, _, rule) => { (draft.results[result.id] as AreaProfileResult).inputs.near = rule }}
        />
      )}
      {hasYear && <YearField result={result} />}
    </Inputs>
  )
}

type AdaNumber = 'miles' | 'gapSqMi' | 'breakMin'
type AdaLike = AdaAreaResult | ParatransitResult
/** One of its numbers. Only one that is not the usual is saved. */
export const useAdaNumber = (label: string, { id }: AdaLike, name: AdaNumber, usual: (project: Project) => number = () => USUAL_ADA[name]) =>
  useField<number | null>(label, [id], (project) => (project.results[id] as AdaLike | undefined)?.inputs[name] ?? usual(project), (draft, _, value) => {
    const { inputs } = draft.results[id] as AdaLike
    if (value === usual(draft)) delete inputs[name]
    else if (value !== null) inputs[name] = value
  })
export function AdaSubject({ result }: { result: AdaAreaResult }) {
  const miles = useAdaNumber('Set distance', result, 'miles')
  return (
    <>
      <RoutesFields result={result} of={ownRoutes} />
      <AmountField label="Distance" numberLabel="Distance in miles" unit="mi" min={USUAL_ADA.miles} max={MOST_ADA_MILES} from={USUAL_ADA.miles} to={MOST_ADA_MILES} step={0.25} decimals={2} {...miles} />
    </>
  )
}
const BASES = (Object.keys(ADA_BASIS) as (keyof typeof ADA_BASIS)[]).map((value) => ({ value, label: value === 'peak' ? 'Peak' : 'All hours', full: ADA_BASIS[value] }))
export function AdaInputs({ result }: { result: AdaAreaResult }) {
  return (
    <Inputs result={result} onReset={hasAdaRules(result) && (() => edit('Reset inputs', result, ({ inputs }) => resetAdaRules(inputs)))}>
      <AdaRules result={result} />
      <YearField result={result} />
    </Inputs>
  )
}
export const hasAdaRules = ({ inputs: { basis, gapSqMi, breakMin, areaId } }: AdaLike): boolean => !!(basis || areaId) || gapSqMi !== undefined || breakMin !== undefined
export const resetAdaRules = (inputs: AdaLike['inputs']): void => { delete inputs.basis; delete inputs.areaId; delete inputs.gapSqMi; delete inputs.breakMin }
/** How the area is drawn, besides the distance. */
export function AdaRules({ result }: { result: AdaLike }) {
  const gaps = useAdaNumber('Set gaps', result, 'gapSqMi')
  const pause = useAdaNumber('Set out-of-service gap', result, 'breakMin')
  return (
    <>
      <ChoiceField label="Basis" value={result.inputs.basis ?? 'peak'} options={BASES} onChange={(value) => edit('Set basis', result, ({ inputs }) => { if (value === 'all') inputs.basis = value; else delete inputs.basis })} />
      <NumberField label="Fill gaps to" unit="sq mi" min={0} max={25} step={0.25} decimals={2} {...gaps} />
      <AreaField label="Within" inputs={result.inputs} none="Everywhere" onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />
      <NumberField label="Out-of-service gap" unit="min" min={15} max={720} step={15} decimals={0} {...pause} />
    </>
  )
}

const KINDS = [{ kind: 'bus', label: 'Bus stops' }, { kind: 'rail', label: 'Rail stations' }] as const
export const CoverageSubject = ({ result }: { result: CoverageResult }) => (
  <>
    <RoutesFields result={result} of={ownRoutes} />
    <AreaField inputs={result.inputs} none="Everywhere" onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />
  </>
)
export function CoverageInputs({ result }: { result: CoverageResult }) {
  const project = useProject((current) => current)
  const { day, time, near } = result.inputs
  const modes = new Set(routesMeant(project, result.inputs).map(({ mode }) => kindOfMode(mode)))
  const midday = middayOf(project.study)
  const isChanged = !!(day || near || time !== midday)
  return (
    <Inputs result={result} onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.day; delete inputs.near; inputs.time = midday }))}>
      <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />
      <PartField time={time} onChange={(value) => edit('Set time', result, ({ inputs }) => setTime(inputs, value))} />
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
      <YearField result={result} />
    </Inputs>
  )
}

/** Draws one more point for it. */
const pointFor = ({ id }: ReachResult | TimesResult) => <AddPoint onClick={() => addPointTo(id, ({ results }, points) => { const own = results[id] as ReachResult; own.inputs.ids = [...new Set([...own.inputs.ids, ...points])] })} />
const WAYS = [{ value: 'foot', label: 'On foot', icon: Footprints }, { value: 'transit', label: 'Transit', icon: BusFront }] as const
/** Transit alone leaves out what can only be reached on foot. */
export function TravelField({ inputs, onChange }: { inputs: Pick<ReachResult['inputs'], 'transit'>; onChange: (travel: Travel) => void }) {
  const travel = travelOf(inputs)
  return <TogglesField label="Travel" options={WAYS} value={travel === 'both' ? ['foot', 'transit'] : [travel]} onChange={(ways) => onChange(ways.length > 1 ? 'both' : ways[0]!)} />
}
export function ReachSubject({ result }: { result: ReachResult }) {
  const project = useProject((current) => current)
  return (
    <>
      <PlacesPicker label="From" sections={withUsed(project, (id) => project.features[id]?.type === 'point')} chosen={result.inputs.ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} beside={pointFor(result)} />
      <TravelField inputs={result.inputs} onChange={(travel) => edit('Set travel', result, ({ inputs }) => setTravel(inputs, travel))} />
      {result.inputs.transit && hasRoutes(project) && <RoutesFields result={result} of={transitOf} />}
    </>
  )
}
export function ReachInputs({ result }: { result: ReachResult }) {
  const { minutes, transit } = result.inputs
  const change = (label: string, set: (own: NonNullable<ReachResult['inputs']['transit']>) => void) => edit(label, result, ({ inputs }) => { if (inputs.transit) set(inputs.transit) })
  return (
    <Inputs result={result}>
      {transit && (
        <>
          <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <PeriodField label="Leaving" from={transit.from} to={transit.to} onChange={(from, to) => change('Set period', (own) => Object.assign(own, { from, to }))} />
        </>
      )}
      <MinutesFields minutes={minutes} max={mostMinutes(result.inputs)} onChange={(set) => edit('Set minutes', result, ({ inputs }) => set(inputs.minutes))} />
      <YearField result={result} />
    </Inputs>
  )
}
const TIMES = [0, 1, 2]
/** Up to three times. `onChange` gets what to do to the list of them. */
export const MinutesFields = ({ minutes, max, onChange }: { minutes: readonly number[]; max: number; onChange: (set: (minutes: number[]) => void) => void }) => (
  <Row label="Minutes">
    <div className="times">
      {TIMES.map((at) => <MinutesField key={at} at={at} value={minutes[at] ?? null} max={max} onChange={onChange} />)}
    </div>
  </Row>
)
/** One of them. An emptied one goes once the field is left, so that the others keep their places while typing. */
function MinutesField({ at, value, max, onChange }: { at: number; value: number | null; max: number; onChange: (set: (minutes: number[]) => void) => void }) {
  const names = ['First time', 'Second time', 'Third time']
  const isEmptied = useRef(false)
  /** A new one counts once the field is left: before, 15 would first be 1. */
  const [added, setAdded] = useState<number | null>(null)
  const change = (next: number | null) => {
    if (value === null) return setAdded(next)
    isEmptied.current = next === null
    if (next !== null) onChange((minutes) => { minutes[at] = next })
  }
  const end = () => {
    if (value === null && added !== null) onChange((minutes) => { minutes.push(added) })
    setAdded(null)
    if (isEmptied.current && value !== null) onChange((minutes) => { minutes.splice(at, 1) })
    isEmptied.current = false
    store.endGesture()
  }
  return <NumberField label={names[at]!} hideLabel min={1} max={max} step={5} decimals={0} optional value={value ?? added} onChange={change} onStart={() => store.beginGesture('Set minutes')} onEnd={end} onCancel={() => { setAdded(null); store.cancelGesture() }} />
}

/** Of those that are about transit routes alone. */
export const RoutesSubject = ({ result }: { result: FrequencyResult | CostResult }) => <RoutesFields result={result} of={ownRoutes} />
const SHOWN_FOR = [{ value: 'all', label: 'All', full: 'All residents' }, { value: 'minority', label: 'Minority', full: 'Minority above average' }, { value: 'lowIncome', label: 'Low-income', full: 'Low-income above average' }] as const
export const EquitySubject = ({ result }: { result: EquityResult }) => (
  <>
    <RoutesFields result={result} of={ownRoutes} />
    <ChoiceField label="Show on map" value={result.only ?? 'all'} options={[...SHOWN_FOR]} onChange={(value) => edit('Set hexagons', result, (own) => { if (value === 'all') delete own.only; else own.only = value })} />
  </>
)
export function EquityInputs({ result }: { result: EquityResult }) {
  const project = useProject((current) => current)
  const { lowIncome } = project.study
  return (
    <Inputs result={result}>
      {networkMeant(project, result.inputs.network) === 'compare' && <SettingsRow label="Limit" section="equity">{limitText(policyOf(project.study).limit)}</SettingsRow>}
      <SettingsRow label="Low-income" section="equity">{LOW_INCOME[lowIncome]}</SettingsRow>
      <YearField result={result} />
    </Inputs>
  )
}

const LEAST = [{ value: 'any', label: 'Any', full: 'Any frequency' }, ...[10, 15, 30, 60].map((every) => ({ value: String(every), label: String(every), full: `Every ${every} min or better` }))]
/** A standard of the project may be another than the usual ones. */
const targetsWith = (target: number) => (LEAST.some(({ value }) => value === String(target)) ? LEAST.slice(1) : [...LEAST.slice(1), { value: String(target), label: String(target), full: `Every ${target} min or better` }].sort((a, b) => Number(a.value) - Number(b.value)))
const SHOWN = [{ value: 'all', label: 'All', full: 'Everywhere' }, { value: 'not', label: 'Not near', full: 'Not near transit' }, { value: 'under', label: 'Underserved' }] as const
export function DemandSubject({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { without } = result.inputs
  const show = (value: (typeof SHOWN)[number]['value']) => edit('Set places', result, (draft) => {
    const { inputs } = draft
    // What a place could have says more there than how much demand it has.
    if (value === 'under') draft.shade = 'supported'
    const { routes = 'all', network, day } = inputs.without ?? {}
    if (value === 'all') delete inputs.without
    else inputs.without = { routes, ...(network && { network }), ...(day && { day }), ...(value === 'under' && { under: true as const, time: middayOf(project.study) }) }
  })
  return (
    <>
      <AreaField canBeNear canHaveBuffers inputs={result.inputs} none={AROUND} onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />
      <GeographyFields result={result} />
      {(without || hasRoutes(project)) && <ChoiceField label="Service filter" value={without ? without.under ? 'under' : 'not' : 'all'} options={[...SHOWN]} onChange={show} />}
      {without && <RoutesFields result={result} of={(inputs) => (inputs as DemandResult['inputs']).without} />}
    </>
  )
}
export function DemandInputs({ result }: { result: DemandResult }) {
  const { without } = result.inputs
  const change = (label: string, set: (own: NonNullable<DemandResult['inputs']['without']>) => void) => edit(label, result, ({ inputs }) => { if (inputs.without) set(inputs.without) })
  return (
    <Inputs result={result}>
      <GeographySettings result={result} />
      {without && (
        <>
          {!without.under && <ChoiceField label="Frequency" unit="min" value={String(without.frequentMin ?? 'any')} options={LEAST} onChange={(value) => change('Set frequency', (own) => { if (value === 'any') delete own.frequentMin; else own.frequentMin = Number(value) })} />}
          <DayField day={without.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <PartField time={without.time} onChange={(time) => change('Set time', (own) => setTime(own, time))} />
        </>
      )}
      <YearField result={result} />
    </Inputs>
  )
}

export function RouteReachSubject({ result }: { result: RouteReachResult }) {
  const project = useProject((current) => current)
  const { lines = [] } = result.inputs
  const sections = optionsOf(project, (id) => project.features[id]?.type === 'line' || project.features[id]?.type === 'route')
  return (
    <>
      <WithinField result={result} />
      {hasRoutes(project) && <RoutesFields result={result} of={ownRoutes} canCompare={false} />}
      {(sections.length > 0 || lines.length > 0) && (
        <Picker label="Lines" sections={sections} chosen={lines} onChange={(next) => edit('Set lines', result, ({ inputs }) => {
          if (next.length) inputs.lines = next as string[]
          else delete inputs.lines
        })} />
      )}
    </>
  )
}
export function RouteReachInputs({ result }: { result: RouteReachResult }) {
  const project = useProject((current) => current)
  const { day } = result.inputs
  if (!hasRoutes(project) && !yearsAhead(project).length) return null
  return (
    <Inputs result={result}>
      {hasRoutes(project) && <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />}
      <YearField result={result} />
    </Inputs>
  )
}

export function FrequencySubject({ result }: { result: FrequencyResult }) {
  const project = useProject((current) => current)
  const { metric = 'frequency', target = TARGET, lines = [] } = result.inputs
  const options = (Object.keys(METRICS) as (keyof typeof METRICS)[]).map((value) => ({ value, label: METRICS[value] }))
  return <>
    <RoutesSubject result={result} />
    <SelectField label="Measure" options={options} value={metric} onChange={(value) => edit('Set measure', result, ({ inputs }) => { inputs.metric = value; if (value === 'standard') inputs.target ??= targetFor(project.study) })} />
    {metric === 'standard' && <ChoiceField label="Target" unit="min" options={targetsWith(target)} value={String(target)} onChange={(value) => edit('Set target', result, ({ inputs }) => { inputs.target = Number(value) })} />}
    <Picker label="Corridors" sections={optionsOf(project, (id) => isPath(project.features[id]))} chosen={lines} onChange={(next) => edit('Set corridors', result, ({ inputs }) => { if (next.length) inputs.lines = next as string[]; else delete inputs.lines })}
      beside={<AddLine onClick={() => addLineTo(result.id, ({ results }, drawn) => { const own = results[result.id]; if (own?.kind === 'frequency') own.inputs.lines = [...new Set([...own.inputs.lines ?? [], ...drawn])] })} />} />
    {!lines.length && <AreaField inputs={result.inputs} none="Everywhere" onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />}
  </>
}
export function FrequencyInputs({ result }: { result: FrequencyResult }) {
  const { day, time, people, names, lines, metric = 'frequency' } = result.inputs
  return (
    <Inputs result={result}>
      {metric !== 'days' && <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />}
      {(metric === 'frequency' || metric === 'standard') && <PartField time={time} onChange={(value) => edit('Set time', result, ({ inputs }) => setTime(inputs, value))} />}
      {!lines?.length && <Switch label="Residents and jobs" checked={!!people} onChange={(on) => edit('Count residents and jobs', result, ({ inputs }) => { inputs.people = on })} />}
      {!lines?.length && <Switch label="Street names" checked={!!names} onChange={(on) => edit('Find street names', result, ({ inputs }) => { if (on) inputs.names = true; else delete inputs.names })} />}
    </Inputs>
  )
}

export const MEASURES: { value: TimesMeasure; label: string }[] = [{ value: 'jobs', label: 'Job access' }, { value: 'to', label: 'To a place' }, { value: 'between', label: 'Between places' }]
/** How long a trip may take. */
export function WithinField({ result }: { result: TimesResult | RouteReachResult | FlowsResult }) {
  const within = useField<number | null>('Set minutes', [result.id], ({ results }, id) => (results[id] as TimesResult | RouteReachResult | FlowsResult).inputs.minutes ?? USUAL_MINUTES, ({ results }, id, value) => { if (value) (results[id] as TimesResult | RouteReachResult).inputs.minutes = value })
  return <AmountField label={result.kind !== 'routeReach' ? 'Travel time limit' : 'Within'} numberLabel="Within minutes" unit="min" min={5} max={90} from={15} to={90} step={5} decimals={0} {...within} />
}
export function TimesSubject({ result }: { result: TimesResult }) {
  const project = useProject((current) => current)
  const { measure, ids } = result.inputs
  return (
    <>
      <SelectField label="Times" value={measure} options={MEASURES} onChange={(value) => edit('Set times', result, ({ inputs }) => { inputs.measure = value })} />
      {measure !== 'jobs' && <PlacesPicker label={measure === 'to' ? 'To' : 'Places'} sections={withUsed(project, (id) => project.features[id]?.type === 'point')} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} beside={pointFor(result)} />}
      {measure === 'jobs' && <WithinField result={result} />}
      {measure !== 'between' && <AreaField label="Origin area" canBeNear inputs={result.inputs} none={AROUND} onChange={(area) => edit('Set area', result, ({ inputs }) => setArea(inputs, area))} />}
      {measure !== 'between' && <GeographyFields result={result} />}
      <RoutesFields result={result} of={transitOf} />
    </>
  )
}
export function TimesInputs({ result }: { result: TimesResult }) {
  const { measure, transit } = result.inputs
  const change = (label: string, set: (own: TimesResult['inputs']['transit']) => void) => edit(label, result, ({ inputs }) => set(inputs.transit))
  return (
    <Inputs result={result}>
      {measure !== 'between' && <GeographySettings result={result} />}
      <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
      <PeriodField label={measure === 'to' ? 'Arriving' : 'Leaving'} from={transit.from} to={transit.to} onChange={(from, to) => change('Set period', (own) => Object.assign(own, { from, to }))} />
      {measure !== 'between' && <YearField result={result} />}
    </Inputs>
  )
}

export function RidershipSubject({ result }: { result: RidershipResult }) {
  const project = useProject((current) => current)
  const { routes } = result.inputs
  const network = networkMeant(project, 'compare')
  return <RoutesPicker network={network} chosen={routes} onChange={(next) => edit('Set transit routes', result, ({ inputs }) => { inputs.routes = network === 'compare' ? withPairs(project, routes, next) : next })} />
}
export function RidershipInputs({ result }: { result: RidershipResult }) {
  const project = useProject((current) => current)
  const { without } = result.inputs
  if (!without && !yearsAhead(project).length) return null
  return (
    <Inputs result={result} onReset={!!without && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.without }))}>
      {without && <Value label="Excluded routes">{String(without.length)}</Value>}
      <YearField result={result} />
    </Inputs>
  )
}
export function CostInputs({ result }: { result: CostResult }) {
  const project = useProject((current) => current)
  const { cost } = project.study
  const from = costFrom(project, result)
  return (
    <Inputs result={result}>
      {from && <Value label="Cost from">{from}</Value>}
      <SettingsRow label="Rate" section="cost">{`${dollars(cost.perHour)} per ${cost.hours} hour`}</SettingsRow>
      <SettingsRow label="Layover" section="cost">{layoverText(cost)}</SettingsRow>
    </Inputs>
  )
}

const ABOUT = [{ value: 'stops', label: 'Stops' }, { value: 'transfers', label: 'Transfers' }] as const
export function StopsSubject({ result }: { result: StopsResult }) {
  const project = useProject((current) => current)
  const { stops } = result.inputs
  const inFeeds = useFeedOptions({ withRoutes: false, withStops: true })
  const { routes } = result.inputs
  const served = useMemo(() => stopsServed(project, routes), [project, routes])
  const every = [...withUsed(project, (id) => isStop(project, id)), ...inFeeds]
  const sections = served ? onlyThose(every, (id) => served.has(id)) : every
  return (
    <>
      <RoutesFields result={result} of={ownRoutes} canCompare={false} then={(own, draft) => {
        const { inputs } = own as StopsResult
        const left = stopsServed(draft, inputs.routes)
        if (!left || !inputs.stops) return
        inputs.stops = inputs.stops.filter((stop) => left.has(stop))
        if (!inputs.stops.length) delete inputs.stops
      }} />
      {/* All of them is more than the list, so choosing one means only that one. */}
      <Picker label="Stops" withAll all={[]} sections={sections} chosen={stops ?? 'all'} onChange={(next) => edit('Set stops', result, ({ inputs }) => {
        if (next === 'all') delete inputs.stops
        else inputs.stops = withUnlisted(project, sections, stops ?? [], next)
      })} />
      <ChoiceField label="Show" value={result.inputs.show ?? 'stops'} options={[...ABOUT]} onChange={(value) => edit('Set inputs', result, (own) => { if (value === 'transfers') own.inputs.show = value; else delete own.inputs.show; forgetBreaks(own) })} />
      {!result.inputs.show && <StopShadeField result={result} />}
    </>
  )
}
/** What the map of stops is colored by. */
function StopShadeField({ result }: { result: StopsResult }) {
  return <ChoiceField label="Color by" value={result.shade ?? 'trips'} options={STOP_SHADES.map((one) => (one.value === 'transfers' ? { ...one, label: 'Transfers', full: one.label } : one))} onChange={(value) => edit('Color map', result, (own) => shadeBy(own, value))} />
}
export function StopsInputs({ result }: { result: StopsResult }) {
  const { day } = result.inputs
  const close = useField<number | null>('Set near threshold', [result.id], ({ results }, id) => (results[id] as StopsResult).inputs.closeFt, ({ results }, id, value) => { if (value) (results[id] as StopsResult).inputs.closeFt = value })
  const far = useField<number | null>('Set far apart', [result.id], ({ results }, id) => farOf((results[id] as StopsResult).inputs), ({ results }, id, value) => {
    const { inputs } = results[id] as StopsResult
    if (value === FAR_FT) delete inputs.farFt
    else if (value) inputs.farFt = value
  })
  const place = useField<number | null>('Set transfer place', [result.id], ({ results }, id) => placeFtOf((results[id] as StopsResult).inputs), ({ results }, id, value) => {
    const { inputs } = results[id] as StopsResult
    if (value === PLACE_FT) delete inputs.placeFt
    else if (value) inputs.placeFt = value
  })
  const days = <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />
  if (result.inputs.show) return (
    <Inputs result={result} onReset={(!!day || result.inputs.placeFt !== undefined) && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.day; delete inputs.placeFt }))}>
      {days}
      <AmountField label="Transfer place" numberLabel="Transfer place feet" unit="ft" min={50} max={1320} from={100} to={1320} step={10} decimals={0} {...place} />
    </Inputs>
  )
  return (
    <Inputs result={result} onReset={(!!day || result.inputs.farFt !== undefined) && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.day; delete inputs.farFt }))}>
      {days}
      <AmountField label="Near threshold" numberLabel="Near threshold feet" unit="ft" min={50} max={5280} from={100} to={1200} step={50} decimals={0} {...close} />
      <AmountField label="Far threshold" numberLabel="Far threshold feet" unit="ft" min={result.inputs.closeFt} max={10560} from={600} to={5280} step={100} decimals={0} {...far} />
    </Inputs>
  )
}
