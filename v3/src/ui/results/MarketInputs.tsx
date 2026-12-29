// What a result of Market Analysis is about: where, how far around it, and what the map shows. It is about the places on a map, or about
// what is along each transit route or line. Those are two kinds of result.
import { Footprints, Hexagon, MapPinned, Route, Ruler } from 'lucide-react'
import { ANALYSES, isPlace, isPoint, isRoute, middayOf, USUAL_LEAST_MI } from '../../analyses/index.ts'
import { yearsAhead } from '../../project/forecast.ts'
import { hasRoutes } from '../../project/routes.ts'
import { amountOf, isAllPolygons, measureOf, MOST, nearOf, remeasured, ruleOf, USUAL_WITHIN } from '../../project/near.ts'
import { isPath } from '../../project/shape.ts'
import type { DemandResult, Id, NearRule, Project, RouteReachResult } from '../../project/types.ts'
import { showAs } from '../../results.ts'
import { store } from '../../session.ts'
import { select, view } from '../../view.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { ChoiceField } from '../controls/Choice.tsx'
import { Picker } from '../controls/Picker.tsx'
import { Switch } from '../controls/Switch.tsx'
import { useField } from '../details/useField.ts'
import { useProject } from '../hooks.ts'
import { AddPoint, DayField, edit, FieldGroup, optionsOf, ownRoutes, PartField, PlacesPicker, RoutesFields, setDay, setTime, withUsed, YearField } from './fields.tsx'
import { allocationsOf, GeographyFields, GeographySettings } from './Geography.tsx'
import { Inputs, LEAST, WithinField } from './inputs.tsx'
import { addPointTo } from './setupDraft.ts'

type Inputs = DemandResult['inputs']
const VIEWS = [{ value: 'places', label: 'Places', icon: Hexagon }, { value: 'routes', label: 'Routes', icon: Route }] as const
/** What each view was asked before it showed the other, for when it goes back. Undo has the rest. */
const views = new Map<Id, { places?: Pick<DemandResult, 'inputs' | 'shade'>; routes?: RouteReachResult['inputs'] }>()
function showView(result: DemandResult | RouteReachResult, view: (typeof VIEWS)[number]['value']): void {
  const { id } = result
  const project = store.get()
  const known = views.get(id)
  if (result.kind === 'demand' && view !== 'places') {
    const { inputs, shade } = result
    views.set(id, { ...known, places: { inputs, shade } })
    const { without, future, around = [] } = inputs
    const own = known?.routes ?? (ANALYSES.routeReach.start(project, around)?.inputs ?? { routes: 'all', minutes: 45, segments: { leastMi: USUAL_LEAST_MI } })
    return showAs(`Show ${view}`, result, 'routeReach', (next) => {
      delete (next as { shade?: string }).shade
      const { future: _, ...rest } = own
      next.inputs = structuredClone({ ...rest, ...(without?.day && { day: without.day }), ...(without?.time && { time: without.time }), ...(without?.network === 'existing' && { network: 'existing' as const }), ...(future !== undefined && { future }) })
    })
  }
  if (result.kind !== 'routeReach' || view !== 'places') return
  views.set(id, { ...known, routes: result.inputs })
  const { routes, lines = [], future } = result.inputs
  const { inputs, shade } = known?.places ?? ANALYSES.demand.start(project, [...routes === 'all' ? [] : routes, ...lines]) ?? { inputs: {}, shade: 'supported' }
  showAs('Show places', result, 'demand', (next) => {
    const { future: _, ...rest } = inputs
    next.inputs = structuredClone({ ...rest, ...(future !== undefined && { future }) })
    next.shade = shade
  })
}
/** Places are all there is without a transit route or a line. */
function ViewField({ result }: { result: DemandResult | RouteReachResult }) {
  const project = useProject((current) => current)
  if (result.kind === 'demand' && !ANALYSES.routeReach.start(project, [])) return null
  return <ChoiceField label="Show" look="icons" value={result.kind === 'demand' ? 'places' : 'routes'} options={VIEWS} onChange={(view) => showView(result, view)} />
}
/** A polygon by itself is the area of the result, which is then listed under it. */
function setPlaces(inputs: Inputs, chosen: readonly string[], project: Project): void {
  delete inputs.areaId
  delete inputs.around
  if (chosen.length === 1 && project.features[chosen[0]!]?.type === 'polygon' && !inputs.separate) inputs.areaId = chosen[0]!
  else inputs.around = [...chosen]
  if (chosen.length < 2) delete inputs.separate
}
/** What a result was about before it was about the entire project, for when it goes back. */
const before = new Map<Id, readonly string[]>()
const WAYS = [{ value: 'straight', label: 'Straight', full: 'Straight line', icon: Ruler }, { value: 'walk', label: 'Walk', full: 'Walk along streets', icon: Footprints }] as const
const OWN = { value: 'own', label: 'Own', full: 'Own distance of each place', icon: MapPinned } as const
function AreaFields({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { id, inputs: { areaId, around, buffers, separate } } = result
  const chosen = around ?? (areaId ? [areaId] : null)
  const place = (keys: readonly string[]) => edit('Set area', result, ({ inputs }, draft) => setPlaces(inputs, keys, draft))
  const all = (isAll: boolean) => {
    if (isAll) before.set(id, chosen ?? [])
    edit('Set area', result, ({ inputs }, draft) => {
      const back = (before.get(id) ?? (draft.study.areaId ? [draft.study.areaId] : [])).filter((key) => isPlace(draft, key))
      if (!isAll) return setPlaces(inputs, back, draft)
      for (const name of ['areaId', 'around', 'buffers', 'separate'] as const) delete inputs[name]
    })
  }
  return (
    <>
      <Switch label="Entire project" checked={!chosen} onChange={all} />
      {chosen && <PlacesPicker label="Around" withRoutes sections={withUsed(project, (key) => isPlace(project, key))} chosen={chosen} onChange={place}
        beside={<AddPoint onClick={() => addPointTo(id, (draft, points) => { const own = draft.results[id]; if (own?.kind === 'demand') setPlaces(own.inputs, [...new Set([...own.inputs.around ?? (own.inputs.areaId ? [own.inputs.areaId] : []), ...points.filter((key) => isPoint(draft, key))])], draft) })} />} />}
      {!(chosen && isAllPolygons(project, chosen)) && <DistanceFields result={result} canBeOwn={!!buffers || differ(project, chosen ?? [])} />}
      {chosen && (chosen.length > 1 || separate) && <Switch label="Separate areas" checked={!!separate} onChange={(on) => edit('Set areas', result, ({ inputs }) => {
        if (!on) return void delete inputs.separate
        inputs.separate = true
        if (inputs.allocation === 'whole') delete inputs.allocation
      })} />}
    </>
  )
}
/** Whether the places have distances of their own that are not all the same. */
const differ = (project: Project, ids: readonly string[]): boolean => new Set(ids.filter((id) => project.features[id] && project.features[id].type !== 'polygon').map((id) => JSON.stringify(nearOf(project, id)))).size > 1
function DistanceFields({ result, canBeOwn }: { result: DemandResult; canBeOwn: boolean }) {
  const { id, inputs } = result
  const rule = inputs.within ?? USUAL_WITHIN
  const measure = measureOf(rule)
  const amount = useField<number | null>('Set distance', [id], ({ results }) => amountOf((results[id] as DemandResult | undefined)?.inputs.within ?? USUAL_WITHIN), (draft, _, value) => {
    const own = (draft.results[id] as DemandResult).inputs
    if (value !== null) own.within = ruleOf(measureOf(own.within ?? USUAL_WITHIN), value)
  })
  const [isWalk, isTimed] = [measure !== 'straight', measure === 'minutes']
  const choose = (way: 'straight' | 'walk' | 'own') => edit('Set distance', result, ({ inputs: own }, { study }) => {
    if (way === 'own') { own.buffers = true; return }
    delete own.buffers
    const next: NearRule = own.within ?? USUAL_WITHIN
    if ((measureOf(next) !== 'straight') !== (way === 'walk')) own.within = remeasured(next, way === 'walk' ? 'minutes' : 'straight', study.walking.speedMph)
  })
  const range = isTimed ? { min: 1, max: MOST.minutes, from: 1, to: 30, step: 1, decimals: 0, unit: 'min' } : { min: 0.05, max: MOST[measure], from: 0.25, to: 3, step: 0.25, decimals: 2, unit: 'mi' }
  return (
    <>
      <ChoiceField label="Distance" value={inputs.buffers ? 'own' : isWalk ? 'walk' : 'straight'} options={canBeOwn ? [...WAYS, OWN] : WAYS} onChange={choose} />
      {!inputs.buffers && <AmountField label={isWalk ? 'Walk' : 'Buffer'} numberLabel={isTimed ? 'Distance in minutes' : 'Distance in miles'} {...range} {...amount} />}
    </>
  )
}

const SHOWN = [{ value: 'all', label: 'All' }, { value: 'not', label: 'Not near', full: 'Not near transit' }, { value: 'under', label: 'Underserved' }] as const
export function DemandSubject({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { without } = result.inputs
  const show = (value: (typeof SHOWN)[number]['value']) => edit('Set places', result, (draft) => {
    const { inputs } = draft
    // What a place could have says more there than how much demand it has.
    if (value === 'under') draft.shade = 'supported'
    const { routes = 'all', network, day, time } = inputs.without ?? { time: middayOf(project.study) }
    if (value === 'all') delete inputs.without
    else inputs.without = { routes, ...(network && { network }), ...(day && { day }), ...(value === 'under' && { under: true as const }), ...(time && { time }) }
  })
  return (
    <>
      <ViewField result={result} />
      <FieldGroup title="Area"><AreaFields result={result} /></FieldGroup>
      <FieldGroup title="Results">
        {!result.inputs.separate && <GeographyFields result={result} />}
        {(without || hasRoutes(project)) && <ChoiceField label="Service filter" value={without ? without.under ? 'under' : 'not' : 'all'} options={[...SHOWN]} onChange={show} />}
        {without && <RoutesFields result={result} of={(inputs) => (inputs as DemandResult['inputs']).without} />}
      </FieldGroup>
    </>
  )
}
export function DemandInputs({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { without } = result.inputs
  if (!without && !allocationsOf(project, result).length && !yearsAhead(project).length) return null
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
  const { lines = [], segments } = result.inputs
  const isSplit = !!segments && !segments.hidden
  const sections = optionsOf(project, (id) => isPath(project.features[id]))
  return (
    <>
      <ViewField result={result} />
      {hasRoutes(project) && <RoutesFields result={result} of={ownRoutes} canCompare={false} />}
      {(sections.length > 0 || lines.length > 0) && (
        <Picker label="Lines" sections={sections} chosen={lines} onChange={(next) => edit('Set lines', result, ({ inputs }) => {
          if (next.length) inputs.lines = next as string[]
          else delete inputs.lines
        })} />
      )}
      <Switch label="Show segments" checked={isSplit} onChange={(on) => showSegments(result, on)} />
      {isSplit && <LeastField result={result} />}
    </>
  )
}
/** Whatever is chosen stays so: a route by all of its segments, and a segment by its route. */
function showSegments(result: RouteReachResult, on: boolean): void {
  const { selected, shapes } = view.get()
  const routes = (selected.length === 1 && selected[0] === result.id && result.output?.routes) || []
  const firsts = routes.map((_, i) => routes.slice(0, i).reduce((sum, { segments }) => sum + (segments?.all.length ?? 0), 0))
  const chosen = shapes.map((row) => (on ? row : firsts.findLastIndex((first) => first <= row)))
  const rows = on ? chosen.flatMap((at) => (routes[at]?.segments?.all ?? []).map((_, i) => firsts[at]! + i)) : [...new Set(chosen)]
  edit(on ? 'Show segments' : 'Hide segments', result, ({ inputs }) => {
    const { leastMi } = inputs.segments ?? { leastMi: USUAL_LEAST_MI }
    inputs.segments = { leastMi, ...(!on && { hidden: true as const }) }
  })
  if (shapes.length && routes.length) select([result.id], rows)
}
function LeastField({ result }: { result: RouteReachResult }) {
  const least = useField<number | null>('Set shortest segment', [result.id], ({ results }, id) => (results[id] as RouteReachResult).inputs.segments?.leastMi ?? USUAL_LEAST_MI, ({ results }, id, value) => { const { segments } = (results[id] as RouteReachResult).inputs; if (value && segments) segments.leastMi = value })
  return <AmountField label="Shortest segment" numberLabel="Shortest segment in miles" unit="mi" min={0.5} max={10} from={0.5} to={5} step={0.5} decimals={1} {...least} />
}
export function RouteReachInputs({ result }: { result: RouteReachResult }) {
  const project = useProject((current) => current)
  const { day, time } = result.inputs
  return (
    <Inputs result={result}>
      <WithinField result={result} />
      {hasRoutes(project) && (
        <>
          <DayField day={day} onChange={(value) => edit('Set day', result, ({ inputs }) => setDay(inputs, value))} />
          <PartField time={time} onChange={(value) => edit('Set time', result, ({ inputs }) => setTime(inputs, value))} />
        </>
      )}
      <YearField result={result} />
    </Inputs>
  )
}
