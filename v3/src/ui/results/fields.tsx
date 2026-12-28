// The fields that more than one analysis has.
import { MapPin, Slash } from 'lucide-react'
import { useId, useMemo, type ReactNode } from 'react'
import { isPlace } from '../../analyses/index.ts'
import { openedFeed, routesFor, routeShown, routesMeant, titleOf, withPairs } from '../../feeds.ts'
import { futureOf } from '../../project/forecast.ts'
import { nameOf } from '../../project/items.ts'
import { sections as listSections, type Row as ListRow } from '../../project/list.ts'
import { feedKey, feedsIn, hasTwoNetworks, isThere, networkMeant, routeKey, stopKey } from '../../project/routes.ts'
import type { AdaAreaResult, AreaProfileResult, CoverageResult, DayType, DemandResult, EquityResult, Id, ComminglingResult, MicrotransitResult, NetworkChoice, ParatransitResult, Project, ReachResult, Result, RouteChoice, RidershipResult, RouteReachResult, RoutesChosen, TimesResult } from '../../project/types.ts'
import { hasUsualName, newName } from '../../resultNames.ts'
import { isFrozen } from '../../results.ts'
import { store } from '../../session.ts'
import { ChoiceField } from '../controls/Choice.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Picker, type PickerOption } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { DAY_BUTTONS } from '../days.ts'
import { ForecastField } from '../details/ForecastSection.tsx'
import { useAllFeeds, useProject } from '../hooks.ts'
import { Badge, Mark } from '../list/Mark.tsx'
import { TimeField } from '../schedule/TimeField.tsx'
import { timeLabel } from '../schedule/times.ts'

import { Value } from '../details/Value.tsx'
import { bufferTexts } from '../details/words.ts'
import { isStudyArea } from '../../project/studyAreas.ts'
const TITLES = { studyAreas: 'Study areas', results: 'Analyses', transitRoutes: 'Transit routes', zones: 'Microtransit zones', features: 'Features', layers: 'Layers' }
/** The things of the list that pass, in its sections and groups. */
export function optionsOf(project: Project, test: (id: Id) => boolean): { title: string; options: PickerOption[] }[] {
  const option = ({ id, kind, item }: ListRow, isMember: boolean): PickerOption => ({ id, label: nameOf(item), mark: <Mark kind={kind} item={item} />, isMember })
  return listSections(project).flatMap(({ id, rows }) => {
    const options = rows.flatMap((row): PickerOption[] => {
      if (!row.members || id === 'studyAreas') return test(row.id) ? [option(row, false)] : []
      const members = row.members.filter((one) => test(one.id))
      return members.length ? [{ id: row.id, label: row.item.name, members: members.map((one) => one.id) }, ...members.map((one) => option(one, true))] : []
    })
    return options.length ? [{ title: TITLES[id], options }] : []
  })
}

/** The same, with those that transit routes use, which the list leaves out. */
export function withUsed(project: Project, test: (id: Id) => boolean) {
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
/** The transit routes and stops of every feed that is open. */
export function useFeedOptions({ withRoutes, withStops }: { withRoutes: boolean; withStops: boolean }): Sections {
  const layers = useAllFeeds()
  const project = useProject((current) => current)
  const routes = !withRoutes ? [] : layers.flatMap((layer): PickerOption[] => {
    const own = (openedFeed(layer)?.routes ?? []).flatMap(({ id }) => routeShown(project, routeKey(layer.id, id)) ?? [])
    return own.length ? [{ id: layer.id, label: layer.name, members: own.map(({ key }) => key) }, ...own.map((route) => ({ id: route.key, label: titleOf(route), mark: <Badge route={route} />, isMember: true }))] : []
  })
  const opened = layers.map((layer) => openedFeed(layer))
  // There can be thousands.
  const stops = useMemo(() => (withStops ? layers.flatMap((layer) => (openedFeed(layer)?.stops ?? []).map(({ id, name, code }): PickerOption => ({ id: stopKey(layer.id, id), label: name, more: code }))) : []), [withStops, ...opened])
  return [...(routes.length ? [{ title: 'Feeds', options: routes }] : []), ...(stops.length ? [{ title: 'Stops in feeds', options: stops }] : [])]
}
/** Of what is listed, only those that pass. */
export const onlyThose = (sections: Sections, test: (id: string) => boolean): Sections => sections.flatMap(({ title, options }) => {
  const own = options.flatMap((option): PickerOption[] => {
    if (!option.members) return test(option.id) ? [option] : []
    const members = option.members.filter(test)
    return members.length ? [{ ...option, members }] : []
  })
  return own.length ? [{ title, options: own }] : []
})
/** What was chosen out of a list, and what cannot be listed because its feed is not open yet. */
export const withUnlisted = (project: Project, sections: Sections, before: readonly string[], chosen: readonly string[]) => {
  const known = new Set(sections.flatMap(({ options }) => options.map(({ id }) => id)))
  return [...chosen, ...before.filter((key) => feedKey(key) && !known.has(key) && isThere(project, key, feedKey(key)!.kind))]
}
export const NETWORK_CHOICES: { value: NetworkChoice | 'proposed'; label: string }[] = [{ value: 'existing', label: 'Existing' }, { value: 'proposed', label: 'Proposed' }, { value: 'compare', label: 'Compare' }]
/** The icons of the tools that draw them. */
export const AddPoint = ({ onClick }: { onClick: () => void }) => <IconButton icon={MapPin} label="Add point" onClick={onClick} />
export const AddLine = ({ onClick }: { onClick: () => void }) => <IconButton icon={Slash} label="Draw line" onClick={onClick} />
/** Which transit routes it is about, and in which network where there are two. */
export function RoutesFields({ result, of, canCompare = true, compareLabel = 'Compare', then }: { result: Result; /** Where both of them are only one thing: what is different. */ compareLabel?: string; /** What else changes with them. */ then?: (own: Result, draft: Project) => void; /** Where its inputs have them. */ of: (inputs: Result['inputs']) => RoutesChosen | undefined; canCompare?: boolean }) {
  const project = useProject((current) => current)
  const { routes, network } = of(result.inputs)!
  const meant = networkMeant(project, canCompare || network !== 'compare' ? network : undefined)
  const set = (label: string, change: Partial<RoutesChosen>) => edit(label, result, (draft, all) => {
    const own = of(draft.inputs)!
    if ('network' in change && (change.network === 'compare') !== (own.network === 'compare') && draft.look) {
      // Colors for how much do not suit what is better or worse.
      const { opacity } = draft.look
      if (opacity === undefined) delete draft.look
      else draft.look = { opacity }
    }
    Object.assign(own, change)
    if (!own.network) delete own.network
    then?.(draft, all)
  })
  return (
    <>
      {(hasTwoNetworks(project) || !!network) && (
        <ChoiceField
          label="Network" value={canCompare || network !== 'compare' ? network ?? 'proposed' : 'proposed'} options={NETWORK_CHOICES.slice(0, canCompare ? 3 : 2).map((one) => (one.value === 'compare' ? { ...one, label: compareLabel } : one))}
          onChange={(value) => { const next = value === 'proposed' ? undefined : value; set('Set network', { network: next, routes: routesFor(project, routes, next) }) }}
        />
      )}
      <RoutesPicker network={meant} chosen={routes} onChange={(next) => set('Set transit routes', { routes: meant === 'compare' ? withPairs(project, routes, next) : next })} />
    </>
  )
}
export function RoutesPicker({ network, chosen, onChange }: { network: NetworkChoice | 'proposed'; chosen: RouteChoice; onChange: (chosen: RouteChoice) => void }) {
  const project = useProject((current) => current)
  const all = routesMeant(project, { routes: 'all', ...(network !== 'proposed' && { network }) }).map(({ key }) => key)
  const isIn = new Set([...all, ...chosen === 'all' ? [] : chosen])
  // Those of the network, and the groups and feeds that have any.
  const sections = onlyThose([...optionsOf(project, (id) => id in project.transitRoutes), ...useFeedOptions({ withRoutes: true, withStops: false })], (id) => isIn.has(id))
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
export function PlacesPicker({ label, sections: drawn, chosen, withRoutes = false, hideLabel, beside, onChange }: { beside?: ReactNode; label: string; sections: Sections; chosen: readonly string[]; withRoutes?: boolean; hideLabel?: boolean; onChange: (chosen: string[]) => void }) {
  const project = useProject((current) => current)
  const sections = [...drawn, ...useFeedOptions({ withRoutes, withStops: true })]
  return <Picker label={label} hideLabel={hideLabel} beside={beside} sections={sections} chosen={chosen} onChange={(next) => onChange(withUnlisted(project, sections, chosen, next as string[]))} />
}
/** The project's day, unless another was chosen. */
export function DayField({ day, onChange }: { day: DayType | undefined; onChange: (day: DayType | null) => void }) {
  const usual = useProject((project) => project.study.day)
  return <ChoiceField label="Day" value={day ?? usual} options={DAY_BUTTONS} onChange={(value) => onChange(value === usual ? null : value)} />
}
/** A part of the project's day. Without one, it is whichever each transit route runs most often in. */
export function PartField({ time, onChange }: { time: string | undefined; onChange: (time: string | null) => void }) {
  const parts = useProject((project) => project.study.dayParts)
  const short = (minutes: number) => timeLabel(minutes).replace(':00', '')
  return (
    <ChoiceField
      label="Time" look="strip" value={parts.some(({ name }) => name === time) ? time! : ANY}
      options={[{ value: ANY, label: 'Best', full: 'Best frequency of day' }, ...parts.map(({ name, from }, i) => ({ value: name, label: name, full: `${name}, ${short(from)}–${short(parts[i + 1]?.from ?? 1440)}` }))]}
      onChange={(value) => onChange(value === ANY ? null : value)}
    />
  )
}
/** No part of the day has this name. */
const ANY = ''
export const setTime = (inputs: { time?: string }, time: string | null) => { if (time) inputs.time = time; else delete inputs.time }
const [USUAL_AREA, NEARBY] = ['', 'near']
export type Area = { areaId?: Id; around?: Id[]; buffers?: true }
const BUFFERS = 'buffers'
const AROUND_LABELS = { [NEARBY!]: '1 mi around chosen places', [BUFFERS]: 'Buffers of chosen places' }
/** The study area, unless another polygon was chosen, or what is near some places. `none` is what there is without either. */
export function AreaField({ inputs: { areaId, around, buffers }, none, canBeNear, canHaveBuffers, onChange, label = 'Area' }: { label?: string; inputs: Area; none: string; canBeNear?: boolean; canHaveBuffers?: boolean; onChange: (area: Area) => void }) {
  const project = useProject((current) => current)
  const areas = project.order.flatMap((id) => { const feature = project.features[id]; return feature?.type === 'polygon' ? [feature] : [] })
  const id = useId()
  const near = buffers ? BUFFERS : NEARBY!
  const distances = around && buffers ? bufferTexts(project, around) : []
  return (
    <>
      <Row label={label} htmlFor={id}>
        <SelectField
          id={id} hideLabel label={label} value={around ? near : areaId ?? USUAL_AREA}
          options={[{ value: USUAL_AREA, label: none }, ...areas.slice().sort((a, b) => Number(isStudyArea(project, b.id)) - Number(isStudyArea(project, a.id))).map(({ id, name }) => ({ value: id, label: name })), ...(canBeNear ? [NEARBY!, ...(canHaveBuffers ? [BUFFERS] : [])].map((value) => ({ value, label: AROUND_LABELS[value]! })) : [])]}
          onChange={(value) => onChange(value === NEARBY ? { around: around ?? [] } : value === BUFFERS ? { around: around ?? [], buffers: true } : value === USUAL_AREA ? {} : { areaId: value })}
        />
      </Row>
      {around && <PlacesPicker label="Places and routes" withRoutes sections={withUsed(project, (id) => isPlace(project, id))} chosen={around} onChange={(chosen) => onChange({ around: chosen, ...(buffers && { buffers }) })} />}
      {distances.length > 0 && <Value label="Buffer distance">{distances.join(', ')}</Value>}
    </>
  )
}
export function setArea(inputs: Area, { areaId, around, buffers }: Area): void {
  delete inputs.areaId
  delete inputs.around
  delete inputs.buffers
  Object.assign(inputs, areaId ? { areaId } : around ? { around, ...(buffers && { buffers }) } : {})
}
/** From one time to another, at least an hour apart once one passes the other. */
export function PeriodField({ label, from, to, onChange }: { label: string; from: number; to: number; onChange: (from: number, to: number) => void }) {
  return (
    <Row label={label}>
      <div className="times times-two">
        <TimeField label={`${label} from`} hideLabel value={from} onChange={(value) => onChange(value, to <= value ? value + 60 : to)} />
        <TimeField label={`${label} until`} hideLabel value={to} onChange={(value) => onChange(from >= value ? Math.max(0, value - 60) : from, value)} />
      </div>
    </Row>
  )
}
export const setDay = (inputs: { day?: DayType }, day: DayType | null) => { if (day) inputs.day = day; else delete inputs.day }

export const ownRoutes = (inputs: Result['inputs']) => inputs as RoutesChosen
export const transitOf = (inputs: Result['inputs']) => (inputs as ReachResult['inputs']).transit
export const edit = <R extends Result>(label: string, { id }: R, change: (result: R, draft: Project) => void) =>
  store.edit(label, (draft) => {
    const own = draft.results[id]
    if (!own || isFrozen(own)) return
    const isUsual = hasUsualName(draft, own)
    change(own as unknown as R, draft)
    if (isUsual) own.name = newName(draft, own, id)
  })
/** The year that residents and jobs are for: the project's, unless another was chosen. */
export function YearField({ result }: { result: AdaAreaResult | ParatransitResult | MicrotransitResult | ComminglingResult | AreaProfileResult | CoverageResult | ReachResult | EquityResult | DemandResult | RidershipResult | RouteReachResult | TimesResult }) {
  const project = useProject((current) => current)
  return (
    <ForecastField value={futureOf(project, result.inputs.future)} onChange={(value) => edit('Set forecast', result, ({ inputs }, { study }) => {
      if (value?.year === study.future?.year && value?.layerId === study.future?.layerId) delete inputs.future
      else inputs.future = value
    })} />
  )
}
