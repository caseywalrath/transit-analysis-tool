// What each analysis is about. Everything else comes from the project's settings.
import { useRef, useState, type ReactNode } from 'react'
import { isPlace, isStop, middayOf } from '../../analyses/index.ts'
import { dollars } from '../../format.ts'
import { openedFeed, routesFor, routeShown, routesMeant, stopShown, titleOf, withPairs } from '../../feeds.ts'
import { usualRule } from '../../project/around.ts'
import { limitText, LOW_INCOME, policyOf } from '../../project/equity.ts'
import { futureOf } from '../../project/forecast.ts'
import { nameOf } from '../../project/items.ts'
import { sections as listSections, type Row as ListRow } from '../../project/list.ts'
import { kindOfMode, nearOf } from '../../project/near.ts'
import { hasStops } from '../../project/network.ts'
import { feedKey, feedsIn, hasRoutes, hasTwoNetworks, isThere, networkMeant, routeKey } from '../../project/routes.ts'
import type { AreaProfileResult, CostResult, CoverageResult, DayType, DemandResult, EquityResult, FrequencyResult, Id, NearRule, NetworkChoice, Project, ReachResult, Result, RouteChoice, RidershipResult, RouteScoresResult, RoutesChosen, StopsResult, TimesMeasure, TimesResult } from '../../project/types.ts'
import { hasUsualName, newName } from '../../resultNames.ts'
import { store } from '../../session.ts'
import { view } from '../../view.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { Button } from '../controls/Button.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Picker, type PickerOption } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { DAYS } from '../days.ts'
import { ForecastField } from '../details/ForecastSection.tsx'
import { RuleRow } from '../details/NearSection.tsx'
import { useField } from '../details/useField.ts'
import { useAllFeeds, useProject } from '../hooks.ts'
import { Badge, Mark } from '../list/Mark.tsx'
import { TimeField } from '../schedule/TimeField.tsx'
import { timeLabel } from '../schedule/times.ts'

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

type Sections = { title: string; options: PickerOption[] }[]
/** The transit routes of every feed that is open, and stops of theirs that are chosen. Thousands of stops are chosen on the map, not in a list. */
function useFeedOptions(chosen: readonly string[], withRoutes: boolean): Sections {
  const layers = useAllFeeds()
  const project = useProject((current) => current)
  const routes = !withRoutes ? [] : layers.flatMap((layer): PickerOption[] => {
    const own = (openedFeed(layer)?.routes ?? []).flatMap(({ id }) => routeShown(project, routeKey(layer.id, id)) ?? [])
    return own.length ? [{ id: layer.id, label: layer.name, members: own.map(({ key }) => key) }, ...own.map((route) => ({ id: route.key, label: titleOf(route), mark: <Badge route={route} />, isMember: true }))] : []
  })
  const stops = chosen.filter((key) => feedKey(key)?.kind === 'stop').flatMap((key) => { const stop = stopShown(project, key); return stop ? [{ id: key, label: stop.name }] : [] })
  return [...(routes.length ? [{ title: 'Feeds', options: routes }] : []), ...(stops.length ? [{ title: 'Stops in feeds', options: stops }] : [])]
}
/** What was chosen out of a list, and what cannot be listed because its feed is not open yet. */
const withUnlisted = (project: Project, sections: Sections, before: readonly string[], chosen: readonly string[]) => {
  const known = new Set(sections.flatMap(({ options }) => options.map(({ id }) => id)))
  return [...chosen, ...before.filter((key) => feedKey(key) && !known.has(key) && isThere(project, key, feedKey(key)!.kind))]
}
const NETWORK_CHOICES: { value: NetworkChoice | 'proposed'; label: string }[] = [{ value: 'proposed', label: 'Proposed' }, { value: 'existing', label: 'Existing' }, { value: 'compare', label: 'Compare' }]
/** Which transit routes it is about, and in which network where there are two. */
function RoutesFields({ result, of, canCompare = true }: { result: Result; /** Where its inputs have them. */ of: (inputs: Result['inputs']) => RoutesChosen | undefined; canCompare?: boolean }) {
  const project = useProject((current) => current)
  const { routes, network } = of(result.inputs)!
  const meant = networkMeant(project, network)
  const set = (label: string, change: Partial<RoutesChosen>) => edit(label, result, (draft) => {
    const own = of(draft.inputs)!
    if ('network' in change && (change.network === 'compare') !== (own.network === 'compare') && draft.look) {
      // Colors for how much do not suit what is better or worse.
      const { opacity } = draft.look
      if (opacity === undefined) delete draft.look
      else draft.look = { opacity }
    }
    Object.assign(own, change)
    if (!own.network) delete own.network
  })
  return (
    <>
      {(hasTwoNetworks(project) || !!network) && (
        <SelectField
          label="Network" value={network ?? 'proposed'} options={canCompare ? NETWORK_CHOICES : NETWORK_CHOICES.slice(0, 2)}
          onChange={(value) => { const next = value === 'proposed' ? undefined : value; set('Set network', { network: next, routes: routesFor(project, routes, next) }) }}
        />
      )}
      <RoutesPicker network={meant} chosen={routes} onChange={(next) => set('Set transit routes', { routes: meant === 'compare' ? withPairs(project, routes, next) : next })} />
    </>
  )
}
function RoutesPicker({ network, chosen, onChange }: { network: NetworkChoice | 'proposed'; chosen: RouteChoice; onChange: (chosen: RouteChoice) => void }) {
  const project = useProject((current) => current)
  const all = routesMeant(project, { routes: 'all', ...(network !== 'proposed' && { network }) }).map(({ key }) => key)
  const isIn = new Set([...all, ...chosen === 'all' ? [] : chosen])
  const sections = [...optionsOf(project, (id) => id in project.transitRoutes), ...useFeedOptions([], true)].flatMap(({ title, options }): Sections => {
    // Those of the network, and the groups and feeds that have any.
    const own = options.flatMap((option): PickerOption[] => {
      if (!option.members) return isIn.has(option.id) ? [option] : []
      const members = option.members.filter((id) => isIn.has(id))
      return members.length ? [{ ...option, members }] : []
    })
    return own.length ? [{ title, options: own }] : []
  })
  // Those of a feed that is not read yet would be lost from all of them. A missing one has none to choose.
  const isWhole = chosen !== 'all' || feedsIn(project).every((layer) => openedFeed(layer) !== undefined)
  return (
    <Picker
      disabled={!isWhole}
      label="Transit routes" withAll sections={sections} chosen={chosen} all={all}
      onChange={(next) => onChange(next === 'all' ? next : withUnlisted(project, sections, chosen === 'all' ? [] : chosen, next))}
    />
  )
}
/** Any number of places, drawn or in a feed. */
function PlacesPicker({ label, sections: drawn, chosen, withRoutes = false, onChange }: { label: string; sections: Sections; chosen: readonly string[]; withRoutes?: boolean; onChange: (chosen: string[]) => void }) {
  const project = useProject((current) => current)
  const sections = [...drawn, ...useFeedOptions(chosen, withRoutes)]
  return <Picker label={label} sections={sections} chosen={chosen} onChange={(next) => onChange(withUnlisted(project, sections, chosen, next as string[]))} />
}
/** The project's day, unless another was chosen. */
function DayField({ day, onChange }: { day: DayType | undefined; onChange: (day: DayType | null) => void }) {
  const usual = useProject((project) => project.study.day)
  return <SelectField label="Day" value={day ?? usual} options={DAYS} onChange={(value) => onChange(value === usual ? null : value)} />
}
/** A part of the project's day. Without one, it is whichever each transit route runs most often in. */
function PartField({ time, onChange }: { time: string | undefined; onChange: (time: string | null) => void }) {
  const parts = useProject((project) => project.study.dayParts)
  const short = (minutes: number) => timeLabel(minutes).replace(':00', '')
  return (
    <SelectField
      label="Time" value={parts.some(({ name }) => name === time) ? time! : ANY}
      options={[{ value: ANY, label: 'Any time' }, ...parts.map(({ name, from }, i) => ({ value: name, label: `${name}, ${short(from)}–${short(parts[i + 1]?.from ?? 1440)}` }))]}
      onChange={(value) => onChange(value === ANY ? null : value)}
    />
  )
}
/** No part of the day has this name. */
const ANY = ''
const setTime = (inputs: { time?: string }, time: string | null) => { if (time) inputs.time = time; else delete inputs.time }
/** The study area, unless another polygon was chosen. `none` is what there is without either. */
function AreaField({ areaId, none, onChange }: { areaId: Id | undefined; none: string; onChange: (areaId: Id | null) => void }) {
  const project = useProject((current) => current)
  const { areaId: usual } = project.study
  const areas = project.order.flatMap((id) => { const feature = project.features[id]; return feature?.type === 'polygon' && id !== usual ? [feature] : [] })
  return (
    <SelectField
      label="Area" value={areaId ?? STUDY}
      options={[{ value: STUDY, label: usual ? project.features[usual]!.name : none }, ...areas.map(({ id, name }) => ({ value: id, label: name }))]}
      onChange={(value) => onChange(value === STUDY ? null : value)}
    />
  )
}
const setArea = (inputs: { areaId?: Id }, areaId: Id | null) => { if (areaId) inputs.areaId = areaId; else delete inputs.areaId }
/** Without a study area. */
const AROUND = '1 mi around the project'
/** From one time to another, at least an hour apart once one passes the other. */
function PeriodField({ label, from, to, onChange }: { label: string; from: number; to: number; onChange: (from: number, to: number) => void }) {
  return (
    <Row label={label}>
      <div className="times times-two">
        <TimeField label={`${label} from`} hideLabel value={from} onChange={(value) => onChange(value, to <= value ? value + 60 : to)} />
        <TimeField label={`${label} until`} hideLabel value={to} onChange={(value) => onChange(from >= value ? Math.max(0, value - 60) : from, value)} />
      </div>
    </Row>
  )
}
const setDay = (inputs: { day?: DayType }, day: DayType | null) => { if (day) inputs.day = day; else delete inputs.day }

const ownRoutes = (inputs: Result['inputs']) => inputs as RoutesChosen
const transitOf = (inputs: Result['inputs']) => (inputs as ReachResult['inputs']).transit
const edit = <R extends Result>(label: string, { id }: R, change: (result: R, draft: Project) => void) =>
  store.edit(label, (draft) => {
    const own = draft.results[id]
    if (!own) return
    const isUsual = hasUsualName(draft, own)
    change(own as unknown as R, draft)
    if (isUsual) own.name = newName(draft, own, id)
  })
/** The year that residents and jobs are for: the project's, unless another was chosen. */
function YearField({ result }: { result: AreaProfileResult | CoverageResult | ReachResult | EquityResult | DemandResult | RidershipResult | RouteScoresResult | TimesResult }) {
  const project = useProject((current) => current)
  return (
    <ForecastField value={futureOf(project, result.inputs.future)} onChange={(value) => edit('Set forecast', result, ({ inputs }, { study }) => {
      if (value?.year === study.future?.year && value?.layerId === study.future?.layerId) delete inputs.future
      else inputs.future = value
    })} />
  )
}
const Inputs = ({ onReset, children }: { onReset: (() => void) | false; children: ReactNode }) => (
  <Section title="Inputs" actions={onReset && <Button kind="quiet" onClick={onReset}>Reset</Button>}>{children}</Section>
)
const isSame = (a: NearRule, b: NearRule) => a.along === b.along && a.miles === b.miles && a.minutes === b.minutes

/** Of a transit route. */
const STARTS = [{ value: 'stops', label: 'Stops' }, { value: 'line', label: 'Whole line' }] as const
export function ProfileInputs({ result }: { result: AreaProfileResult }) {
  const project = useProject((current) => current)
  const { ids, near, whole } = result.inputs
  const hasLines = ids.some((id) => (feedKey(id) ? feedKey(id)!.kind === 'route' : !!project.transitRoutes[id] && hasStops(project.transitRoutes[id])))
  const measured = ids.filter((id) => isPlace(project, id) && project.features[id]?.type !== 'polygon')
  const usual = (current: Project, id: Id): NearRule => {
    if (current.features[id]?.type === 'point') return nearOf(current, id)
    const route = routeShown(current, id)
    return usualRule(current)(route ? kindOfMode(route.mode) : feedKey(id) ? 'bus' : 'point')
  }
  return (
    <Inputs onReset={!!near && (() => edit('Reset distance', result, ({ inputs }) => { delete inputs.near }))}>
      <PlacesPicker label="Around" withRoutes sections={withUsed(project, (id) => isPlace(project, id))} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} />
      {hasLines && (
        <SelectField label="From" value={whole ? 'line' : 'stops'} options={[...STARTS]} onChange={(value) => edit('Set inputs', result, ({ inputs }) => { if (value === 'line') inputs.whole = true; else delete inputs.whole })} />
      )}
      {measured.length > 0 && (
        <RuleRow
          label="Within"
          ids={measured}
          get={(current, id) => (current.results[result.id] as AreaProfileResult | undefined)?.inputs.near ?? usual(current, id)}
          set={(draft, _, rule) => { (draft.results[result.id] as AreaProfileResult).inputs.near = rule }}
        />
      )}
      <YearField result={result} />
    </Inputs>
  )
}

const KINDS = [{ kind: 'bus', label: 'Bus stops' }, { kind: 'rail', label: 'Rail stops' }] as const
/** The value for the project's own study area. No polygon can have it. */
const STUDY = ''

export function CoverageInputs({ result }: { result: CoverageResult }) {
  const project = useProject((current) => current)
  const { areaId, day, time, near } = result.inputs
  const modes = new Set(routesMeant(project, result.inputs).map(({ mode }) => kindOfMode(mode)))
  const midday = middayOf(project.study)
  const isChanged = !!(areaId || day || near || time !== midday)
  return (
    <Inputs onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.areaId; delete inputs.day; delete inputs.near; inputs.time = midday }))}>
      <RoutesFields result={result} of={ownRoutes} />
      <AreaField areaId={areaId} none="None" onChange={(id) => edit('Set area', result, ({ inputs }) => setArea(inputs, id))} />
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

const TIMES = [0, 1, 2]
/** Minutes on foot, and with transit: a ride takes longer than most walks. */
const USUAL = { foot: [5, 10, 15], transit: [30, 45, 60] }
const MODES = [{ value: 'foot', label: 'On foot' }, { value: 'transit', label: 'On foot and transit' }] as const
export function ReachInputs({ result }: { result: ReachResult }) {
  const project = useProject((current) => current)
  const { ids, minutes, transit } = result.inputs
  const sections = withUsed(project, (id) => project.features[id]?.type === 'point')
  const setMode = (mode: keyof typeof USUAL) => edit('Set travel', result, ({ inputs }) => {
    if (mode === (inputs.transit ? 'transit' : 'foot')) return
    if (inputs.minutes.join() === USUAL[inputs.transit ? 'transit' : 'foot'].join()) inputs.minutes = [...USUAL[mode]]
    if (mode === 'transit') inputs.transit = { routes: 'all', from: 420, to: 480 }
    else {
      delete inputs.transit
      inputs.minutes = inputs.minutes.map((one) => Math.min(one, MOST.foot))
    }
  })
  const change = (label: string, set: (own: NonNullable<ReachResult['inputs']['transit']>) => void) => edit(label, result, ({ inputs }) => { if (inputs.transit) set(inputs.transit) })
  return (
    <Inputs onReset={false}>
      <PlacesPicker label="From" sections={sections} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} />
      {(transit || hasRoutes(project)) && <SelectField label="Travel" value={transit ? 'transit' : 'foot'} options={[...MODES]} onChange={setMode} />}
      {transit && (
        <>
          <RoutesFields result={result} of={transitOf} />
          <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <PeriodField label="Leaving" from={transit.from} to={transit.to} onChange={(from, to) => change('Set period', (own) => Object.assign(own, { from, to }))} />
        </>
      )}
      <Row label="Minutes">
        <div className="times">
          {TIMES.map((at) => <MinutesField key={at} result={result} at={at} value={minutes[at] ?? null} max={transit ? MOST.transit : MOST.foot} />)}
        </div>
      </Row>
      <YearField result={result} />
    </Inputs>
  )
}
const MOST = { foot: 60, transit: 90 }
/** One of up to three times. An emptied one goes once the field is left, so that the others keep their places while typing. */
function MinutesField({ result, at, value, max }: { result: ReachResult; at: number; value: number | null; max: number }) {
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
  return <NumberField label={names[at]!} hideLabel min={1} max={max} step={5} decimals={0} optional value={value ?? added} onChange={change} onStart={() => store.beginGesture('Set minutes')} onEnd={end} onCancel={() => { setAdded(null); store.cancelGesture() }} />
}

export function EquityInputs({ result }: { result: EquityResult }) {
  const project = useProject((current) => current)
  const { lowIncome } = project.study
  return (
    <Inputs onReset={false}>
      <RoutesFields result={result} of={ownRoutes} />
      {networkMeant(project, result.inputs.network) === 'compare' && <SettingsRow label="Limit">{limitText(policyOf(project.study).limit)}</SettingsRow>}
      <SettingsRow label="Low-income">{LOW_INCOME[lowIncome]}</SettingsRow>
      <YearField result={result} />
    </Inputs>
  )
}

const LEAST = [{ value: 'any', label: 'Any frequency' }, ...[15, 30, 60].map((every) => ({ value: String(every), label: `Every ${every} min or better` }))]
const SHOWN = [{ value: 'all', label: 'Everywhere' }, { value: 'not', label: 'Not near transit' }, { value: 'under', label: 'Underserved' }] as const
export function DemandInputs({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { areaId, without } = result.inputs
  const change = (label: string, set: (own: NonNullable<DemandResult['inputs']['without']>) => void) => edit(label, result, ({ inputs }) => { if (inputs.without) set(inputs.without) })
  const show = (value: (typeof SHOWN)[number]['value']) => edit('Set places', result, (draft) => {
    const { inputs } = draft
    // What a place could have says more there than how much demand it has.
    if (value === 'under') draft.shade = 'supported'
    const { routes = 'all', network, day } = inputs.without ?? {}
    if (value === 'all') delete inputs.without
    else inputs.without = { routes, ...(network && { network }), ...(day && { day }), ...(value === 'under' && { under: true as const, time: middayOf(project.study) }) }
  })
  return (
    <Inputs onReset={false}>
      <AreaField areaId={areaId} none={AROUND} onChange={(id) => edit('Set area', result, ({ inputs }) => setArea(inputs, id))} />
      {(without || hasRoutes(project)) && <SelectField label="Show" value={without ? without.under ? 'under' : 'not' : 'all'} options={[...SHOWN]} onChange={show} />}
      {without && (
        <>
          <RoutesFields result={result} of={(inputs) => (inputs as DemandResult['inputs']).without} />
          {!without.under && <SelectField label="Frequency" value={String(without.frequentMin ?? 'any')} options={LEAST} onChange={(value) => change('Set frequency', (own) => { if (value === 'any') delete own.frequentMin; else own.frequentMin = Number(value) })} />}
          <DayField day={without.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <PartField time={without.time} onChange={(time) => change('Set time', (own) => setTime(own, time))} />
        </>
      )}
      <YearField result={result} />
    </Inputs>
  )
}

export function ScoresInputs({ result }: { result: RouteScoresResult }) {
  const project = useProject((current) => current)
  const { lines = [], day } = result.inputs
  const sections = optionsOf(project, (id) => project.features[id]?.type === 'line' || project.features[id]?.type === 'route')
  return (
    <Inputs onReset={false}>
      {hasRoutes(project) && <RoutesFields result={result} of={ownRoutes} canCompare={false} />}
      {(sections.length > 0 || lines.length > 0) && (
        <Picker label="Lines" sections={sections} chosen={lines} onChange={(next) => edit('Set lines', result, ({ inputs }) => {
          if (next.length) inputs.lines = next as string[]
          else delete inputs.lines
        })} />
      )}
      {hasRoutes(project) && <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />}
      <YearField result={result} />
    </Inputs>
  )
}

export function FrequencyInputs({ result }: { result: FrequencyResult }) {
  const { day, time } = result.inputs
  return (
    <Inputs onReset={false}>
      <RoutesFields result={result} of={ownRoutes} />
      <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />
      <PartField time={time} onChange={(value) => edit('Set time', result, ({ inputs }) => setTime(inputs, value))} />
    </Inputs>
  )
}

const MEASURES: { value: TimesMeasure; label: string }[] = [{ value: 'between', label: 'Between places' }, { value: 'to', label: 'To a place' }, { value: 'jobs', label: 'Jobs within reach' }]
export function TimesInputs({ result }: { result: TimesResult }) {
  const project = useProject((current) => current)
  const { measure, ids, areaId, transit } = result.inputs
  const within = useField<number | null>('Set minutes', [result.id], ({ results }, id) => (results[id] as TimesResult).inputs.minutes, ({ results }, id, value) => { if (value) (results[id] as TimesResult).inputs.minutes = value })
  const change = (label: string, set: (own: TimesResult['inputs']['transit']) => void) => edit(label, result, ({ inputs }) => set(inputs.transit))
  return (
    <Inputs onReset={false}>
      <SelectField label="Times" value={measure} options={MEASURES} onChange={(value) => edit('Set times', result, ({ inputs }) => { inputs.measure = value })} />
      {measure !== 'jobs' && <PlacesPicker label={measure === 'to' ? 'To' : 'Places'} sections={withUsed(project, (id) => project.features[id]?.type === 'point')} chosen={ids} onChange={(chosen) => edit('Set inputs', result, ({ inputs }) => { inputs.ids = chosen })} />}
      {measure === 'jobs' && <AmountField label="Within" numberLabel="Within minutes" unit="min" min={5} max={90} from={15} to={90} step={5} decimals={0} {...within} />}
      {measure !== 'between' && <AreaField areaId={areaId} none={AROUND} onChange={(id) => edit('Set area', result, ({ inputs }) => setArea(inputs, id))} />}
      <RoutesFields result={result} of={transitOf} />
      <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
      <PeriodField label={measure === 'to' ? 'Arriving' : 'Leaving'} from={transit.from} to={transit.to} onChange={(from, to) => change('Set period', (own) => Object.assign(own, { from, to }))} />
      {measure !== 'between' && <YearField result={result} />}
    </Inputs>
  )
}

export function RidershipInputs({ result }: { result: RidershipResult }) {
  const project = useProject((current) => current)
  const { routes, without } = result.inputs
  const network = networkMeant(project, 'compare')
  return (
    <Inputs onReset={without ? () => edit('Reset inputs', result, ({ inputs }) => { delete inputs.without }) : false}>
      <RoutesPicker network={network} chosen={routes} onChange={(next) => edit('Set transit routes', result, ({ inputs }) => { inputs.routes = network === 'compare' ? withPairs(project, routes, next) : next })} />
      <YearField result={result} />
    </Inputs>
  )
}
export function CostInputs({ result }: { result: CostResult }) {
  const { perHour, hours, layover } = useProject((project) => project.study.cost)
  return (
    <Inputs onReset={false}>
      <RoutesFields result={result} of={ownRoutes} />
      <SettingsRow label="Rate">{`${dollars(perHour)} per ${hours} hour`}</SettingsRow>
      <SettingsRow label="Layover">{`${layover.percent}%`}</SettingsRow>
    </Inputs>
  )
}
/** A setting of the whole project, which opens them. */
export const SettingsRow = ({ label, children }: { label: string; children: string }) => (
  <Row label={label}><button type="button" className="link" onClick={() => view.set({ sourcesOpen: false, settingsOpen: true })}>{children}</button></Row>
)

export function StopsInputs({ result }: { result: StopsResult }) {
  const project = useProject((current) => current)
  const { stops, day } = result.inputs
  const close = useField<number | null>('Set combine within', [result.id], ({ results }, id) => (results[id] as StopsResult).inputs.closeFt, ({ results }, id, value) => { if (value) (results[id] as StopsResult).inputs.closeFt = value })
  const inFeeds = useFeedOptions(stops ?? [], false)
  const sections = [...withUsed(project, (id) => isStop(project, id)), ...inFeeds]
  return (
    <Inputs onReset={!!day && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.day }))}>
      <RoutesFields result={result} of={ownRoutes} canCompare={false} />
      {/* All of them is more than the list, so choosing one means only that one. */}
      <Picker label="Stops" withAll all={[]} sections={sections} chosen={stops ?? 'all'} onChange={(next) => edit('Set stops', result, ({ inputs }) => {
        if (next === 'all') delete inputs.stops
        else inputs.stops = withUnlisted(project, sections, stops ?? [], next)
      })} />
      <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />
      <AmountField label="Combine within" numberLabel="Combine within feet" unit="ft" min={50} max={5280} from={100} to={1200} step={50} decimals={0} {...close} />
    </Inputs>
  )
}
