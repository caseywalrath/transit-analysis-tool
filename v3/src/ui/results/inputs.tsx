// What each analysis is about. Everything else comes from the project's settings.
import { useRef, useState, type ReactNode } from 'react'
import { isPlace, isStop } from '../../analyses/index.ts'
import { dollars } from '../../format.ts'
import { openedFeed, routeShown, routesMeant, stopShown, titleOf } from '../../feeds.ts'
import { usualRule } from '../../project/around.ts'
import { nameOf } from '../../project/items.ts'
import { sections as listSections, type Row as ListRow } from '../../project/list.ts'
import { kindOfMode, nearOf } from '../../project/near.ts'
import { hasStops } from '../../project/network.ts'
import { feedKey, feedsIn, hasRoutes, isThere, routeKey } from '../../project/routes.ts'
import type { AreaProfileResult, CostResult, CoverageResult, DayType, Id, NearRule, Project, ReachResult, Result, RouteChoice, StopsResult } from '../../project/types.ts'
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
import { RuleRow } from '../details/NearSection.tsx'
import { useField } from '../details/useField.ts'
import { useAllFeeds, useProject } from '../hooks.ts'
import { Badge, Mark } from '../list/Mark.tsx'
import { TimeField } from '../schedule/TimeField.tsx'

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
function RoutesPicker({ chosen, onChange }: { chosen: RouteChoice; onChange: (chosen: RouteChoice) => void }) {
  const project = useProject((current) => current)
  const sections = [...optionsOf(project, (id) => id in project.transitRoutes), ...useFeedOptions([], true)]
  // Those of a feed that is not read yet would be lost from all of them. A missing one has none to choose.
  const isWhole = chosen !== 'all' || feedsIn(project).every((layer) => openedFeed(layer) !== undefined)
  return (
    <Picker
      disabled={!isWhole}
      label="Transit routes" withAll sections={sections} chosen={chosen} all={routesMeant(project, 'all').map(({ key }) => key)}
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
const setDay = (inputs: { day?: DayType }, day: DayType | null) => { if (day) inputs.day = day; else delete inputs.day }

const edit = <R extends Result>(label: string, { id }: R, change: (result: R, draft: Project) => void) =>
  store.edit(label, (draft) => {
    const own = draft.results[id]
    if (!own) return
    const isUsual = hasUsualName(draft, own)
    change(own as unknown as R, draft)
    if (isUsual) own.name = newName(draft, own, id)
  })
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
    </Inputs>
  )
}

const KINDS = [{ kind: 'bus', label: 'Bus stops' }, { kind: 'rail', label: 'Rail stops' }] as const
/** The value for the project's own study area. No polygon can have it. */
const STUDY = ''

export function CoverageInputs({ result }: { result: CoverageResult }) {
  const project = useProject((current) => current)
  const { study } = project
  const { routes, areaId, day, near } = result.inputs
  const frequent = useField<number | null>('Set frequent', [result.id], ({ results }, id) => (results[id] as CoverageResult).inputs.frequentMin, ({ results }, id, value) => { if (value) (results[id] as CoverageResult).inputs.frequentMin = value })
  const areas = project.order.flatMap((id) => { const feature = project.features[id]; return feature?.type === 'polygon' && id !== study.areaId ? [feature] : [] })
  const modes = new Set(routesMeant(project, routes).map(({ mode }) => kindOfMode(mode)))
  const isChanged = !!(areaId || day || near)
  return (
    <Inputs onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.areaId; delete inputs.day; delete inputs.near }))}>
      <RoutesPicker chosen={routes} onChange={(chosen) => edit('Set transit routes', result, ({ inputs }) => { inputs.routes = chosen })} />
      <SelectField
        label="Area"
        value={areaId ?? STUDY}
        options={[{ value: STUDY, label: study.areaId ? project.features[study.areaId]!.name : 'None' }, ...areas.map(({ id, name }) => ({ value: id, label: name }))]}
        onChange={(value) => edit('Set area', result, ({ inputs }) => { if (value === STUDY) delete inputs.areaId; else inputs.areaId = value })}
      />
      <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />
      <AmountField label="Frequent" numberLabel="Frequent minutes" unit="min" min={1} max={120} from={5} to={60} step={5} decimals={0} {...frequent} />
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
          <RoutesPicker chosen={transit.routes} onChange={(chosen) => change('Set transit routes', (own) => { own.routes = chosen })} />
          <DayField day={transit.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <Row label="Leaving">
            <div className="times times-two">
              <TimeField label="Leaving from" hideLabel value={transit.from} onChange={(from) => change('Set period', (own) => { own.from = from; if (own.to <= from) own.to = from + 60 })} />
              <TimeField label="Leaving until" hideLabel value={transit.to} onChange={(to) => change('Set period', (own) => { own.to = to; if (own.from >= to) own.from = Math.max(0, to - 60) })} />
            </div>
          </Row>
        </>
      )}
      <Row label="Minutes">
        <div className="times">
          {TIMES.map((at) => <MinutesField key={at} result={result} at={at} value={minutes[at] ?? null} max={transit ? MOST.transit : MOST.foot} />)}
        </div>
      </Row>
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

export function CostInputs({ result }: { result: CostResult }) {
  const { perHour, hours, layover } = useProject((project) => project.study.cost)
  return (
    <Inputs onReset={false}>
      <RoutesPicker chosen={result.inputs.routes} onChange={(chosen) => edit('Set transit routes', result, ({ inputs }) => { inputs.routes = chosen })} />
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
  const { routes, stops, day } = result.inputs
  const close = useField<number | null>('Set combine within', [result.id], ({ results }, id) => (results[id] as StopsResult).inputs.closeFt, ({ results }, id, value) => { if (value) (results[id] as StopsResult).inputs.closeFt = value })
  const inFeeds = useFeedOptions(stops ?? [], false)
  const sections = [...withUsed(project, (id) => isStop(project, id)), ...inFeeds]
  return (
    <Inputs onReset={!!day && (() => edit('Reset inputs', result, ({ inputs }) => { delete inputs.day }))}>
      <RoutesPicker chosen={routes} onChange={(chosen) => edit('Set transit routes', result, ({ inputs }) => { inputs.routes = chosen })} />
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
