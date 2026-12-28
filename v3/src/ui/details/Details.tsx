import { AreaSummary } from '../StudyAreas.tsx'
import { areaState } from '../../areaState.ts'
import { hasService, isZone, setZoned } from '../../project/microtransit.ts'
import { isStudyArea, parentArea, setStudyArea } from '../../project/studyAreas.ts'
import { dropEmptyGroups } from '../../project/arrange.ts'
import { ChartNoAxesColumn, CircleStop, Ellipsis, StickyNote, TrendingUp, X } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PointKind } from '../../drawSettings.ts'
import { areaSqMi } from '../../engines/areas.ts'
import { lengthMi } from '../../engines/paths.ts'
import { itemOf, kindOf, nameOf, usedBy } from '../../project/items.ts'
import { hasBuffer, usesStreets } from '../../project/near.ts'
import { MOST_TOGETHER } from '../../nearby.ts'
import { ridersOf } from '../../project/riders.ts'
import { isFeed, isShapes, type ShapesLayer } from '../../project/routes.ts'
import { isPath } from '../../project/shape.ts'
import { setRole } from '../../project/transit.ts'
import type { Id, LineFeature, PointFeature, Project } from '../../project/types.ts'
import { shortName } from '../../resultNames.ts'
import { stopResult } from '../../results.ts'
import { store } from '../../session.ts'
import { select, view } from '../../view.ts'
import { analyzeAgain, detailsMenu, makeTransit } from '../actions.ts'
import { refreshing, refreshPlaces } from '../add/places.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton, type MenuItem } from '../controls/Menu.tsx'
import { Notice } from '../controls/Notice.tsx'
import { showNumber } from '../controls/number.ts'
import { Progress } from '../controls/Progress.tsx'
import { Section } from '../controls/Section.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { TipsContext } from '../controls/tips.ts'
import { TextField } from '../controls/TextField.tsx'
import { miles, squareMiles } from '../../format.ts'
import { useProject, useResults, useView } from '../hooks.ts'
import { Badge, Mark } from '../list/Mark.tsx'
import { useChangedFigures } from '../motion.ts'
import { POINT_KINDS } from '../pointKinds.ts'
import { ZoneSection } from '../results/MicrotransitInputs.tsx'
import { ResultDetails } from '../results/ResultDetails.tsx'
import { cellOf, layerColumns, useLayerData } from '../table/LayerTable.tsx'
import { mapTips } from '../tips.ts'
import { warnings } from '../warnings.ts'
import { RidersSection } from './DayTable.tsx'
import { FeedDetails } from './FeedDetails.tsx'
import { FilterSection } from './FilterSection.tsx'
import { ForecastSection } from './ForecastSection.tsx'
import { LookSection } from './LookSection.tsx'
import { NearSection, SourcesLink } from './NearSection.tsx'
import { TransitRouteDetails, TransitRoutesDetails } from './TransitRouteDetails.tsx'
import { StopAround } from './StopAround.tsx'
import { Value } from './Value.tsx'
import { useField } from './useField.ts'

type Ids = { ids: readonly Id[] }

function NameField({ id }: { id: Id }) {
  const name = useField('Rename', [id], (project, one) => (project.results[one] ? shortName(project, project.results[one]) : itemOf(project, one)?.name ?? ''), (draft, one, value, was) => {
    const item = itemOf(draft, one)
    if (item) item.name = value.trim() || was
  })
  return <TextField label="Name" hideLabel wraps {...name} />
}

function TypeRow({ ids }: Ids) {
  const kind = useField<PointKind>(
    'Set type',
    ids,
    (project, id) => (project.features[id] as PointFeature | undefined)?.role ?? 'point',
    (draft, id, value) => {
      setRole(draft, id, value === 'point' ? null : value)
    },
  )
  return (
    <div className="c-row">
      <span className="c-row-label">Type</span>
      <Segmented label="Type" options={POINT_KINDS} {...kind} />
    </div>
  )
}

function StopCodeRow({ ids }: Ids) {
  const code = useField('Set stop code', ids, (project, id) => (project.features[id] as PointFeature | undefined)?.stopCode ?? '', (draft, id, value) => {
    const point = draft.features[id]
    if (point?.type !== 'point') return
    if (value) point.stopCode = value
    else delete point.stopCode
  })
  return <TextField label="Stop code" {...code} />
}

function StudyRow({ ids }: Ids) {
  const study = useField('Set study area', ids, (project, id) => isStudyArea(project, id), (draft, id, value) => {
    setStudyArea(draft, id, value)
    dropEmptyGroups(draft)
  })
  return <Switch label="Study area" checked={study.value} onChange={value => {
    const id = ids[0]!
    const project = store.get()
    if (!value && Object.values(project.results).some(result => parentArea(project, result) === id)) {
      areaState.set({ request: { type: 'demote', id } })
    } else study.onChange(value)
  }} />
}

function ZoneRow({ ids }: Ids) {
  const zone = useField('Set microtransit zone', ids, isZone, setZoned)
  return <Switch label="Microtransit zone" checked={zone.value} onChange={zone.onChange} />
}

/** Whether people can walk along lines the street map does not have. Nothing while no distance follows streets. */
function WalkLinkRow({ ids }: Ids) {
  const isUsed = useProject((project) => usesStreets(project) || ids.some((id) => (project.features[id] as LineFeature).walkLink))
  const link = useField('Set walk link', ids, (project, id) => (project.features[id] as LineFeature | undefined)?.walkLink ?? false, (draft, id, value) => {
    const line = draft.features[id]
    if (line?.type !== 'line') return
    if (value) line.walkLink = true
    else delete line.walkLink
  })
  return isUsed && <Switch label="Walk link" checked={link.value} onChange={link.onChange} />
}

function TextRow({ ids }: Ids) {
  const text = useField('Set text', ids, (project, id) => {
    const feature = project.features[id]
    return feature?.type === 'text' ? feature.text : ''
  }, (draft, id, value) => {
    const feature = draft.features[id]
    if (feature?.type === 'text') feature.text = value
  })
  const holder = useRef<HTMLDivElement>(null)
  // A text just placed still says "Text": typing should replace it.
  useEffect(() => {
    if (ids.length !== 1 || text.value !== 'Text' || store.undoLabel() !== 'Add text') return
    const field = holder.current!.querySelector('textarea')!
    field.focus()
    field.select()
  }, [])
  return (
    <div ref={holder}>
      <TextField label="Text" lines={2} {...text} />
    </div>
  )
}

/** The length of a line, or the area of a polygon. */
function Measures({ id }: { id: Id }) {
  const feature = useProject((project) => project.features[id])
  if (feature?.type === 'polygon') return <Value label="Area">{squareMiles(areaSqMi(feature.parts))}</Value>
  if (!isPath(feature)) return null
  return <Value label="Length">{miles(lengthMi(feature.path))}</Value>
}

/** Makes lines into transit routes, or adds them to one. */
function TransitRouteRow({ ids }: Ids) {
  const project = useProject((current) => current)
  const used = usedBy(project)
  // A drawing of a transit route is reached through that transit route.
  if (ids.some((id) => used.has(id))) return null
  const routes = project.order.flatMap((id) => project.transitRoutes[id] ?? [])
  return (
    <SelectField
      label="Transit route"
      value="none"
      options={[{ value: 'none', label: 'None' }, { value: 'new', label: 'New' }, ...routes.map((route) => ({ value: route.id, label: nameOf(route) }))]}
      onChange={(choice) => { if (choice !== 'none') makeTransit(ids, choice) }}
    />
  )
}

function Notes({ ids, focus }: Ids & { focus: boolean }) {
  const notes = useField('Set notes', ids, (project, id) => (project.features[id] ?? project.transitRoutes[id])?.notes ?? '', (draft, id, value) => {
    const item = draft.features[id] ?? draft.transitRoutes[id]
    if (!item) return
    if (value) item.notes = value
    else delete item.notes
  })
  return (
    <div className="notes" ref={(holder) => { if (focus) holder?.querySelector('textarea')?.focus() }}>
      <Section title="Notes">
        <TextField label="Notes" hideLabel lines={3} {...notes} />
      </Section>
    </div>
  )
}

function StopRoutes({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const routes = usedBy(project).get(id)
  if (!routes) return null
  return (
    <Section title="Transit routes">
      {routes.map((routeId) => {
        const route = project.transitRoutes[routeId]!
        return (
          <button key={routeId} type="button" className="row" onClick={() => select([routeId])}>
            <Badge route={route} />
            <span className="row-name">{route.name}</span>
          </button>
        )
      })}
    </Section>
  )
}

/** What is known about the shape of a layer that was chosen. */
/** Whether a layer from OpenStreetMap is being brought up to date. */
function PlacesState({ layer: { id } }: { layer: ShapesLayer }) {
  const { id: current, failed } = useSyncExternalStore(refreshing.subscribe, refreshing.get)
  if (id !== current) return null
  return failed ? <div className="c-section"><Notice kind="error" text={warnings.refreshFailed} action={{ label: 'Retry', onClick: () => void refreshPlaces(id) }} /></div> : <Progress label="Refreshing" share={null} />
}

function LayerDetails({ layer, withForecast }: { layer: ShapesLayer; withForecast: boolean }) {
  const data = useLayerData(layer)
  const [shape, ...more] = useView((current) => current.shapes)
  if (data === null) return <div className="c-section"><Notice kind="error" text={warnings.missingFile} /></div>
  if (!data) return null
  const properties = shape === undefined || more.length ? undefined : data.features[shape]?.properties
  // Of the layer while no shape of it is chosen.
  if (!properties) return (
    <>
      <PlacesState layer={layer} />
      {withForecast && <ForecastSection layer={layer} data={data} />}
      <FilterSection layer={layer} data={data} />
    </>
  )
  const { nameColumn } = layer.source
  const rows = layerColumns(layer, data).flatMap((column) => {
    const value = cellOf(properties[column])
    return value === null || value === '' || column === nameColumn ? [] : [{ column, text: typeof value === 'number' ? showNumber(value) : value }]
  })
  return (
    <Section title={String((nameColumn && properties[nameColumn]) || 'Shape')}>
      {rows.map(({ column, text }) => <Value key={column} label={column}>{text}</Value>)}
    </Section>
  )
}

/** How it behaves on the map. */
function MapSection({ id }: { id: Id }) {
  const item = useProject((project) => itemOf(project, id))!
  const set = (label: string, field: 'locked' | 'unselectable', on: boolean) => {
    store.edit(label, (draft) => {
      const target = itemOf(draft, id)!
      if (on) target[field] = true
      else delete target[field]
    })
    view.set({ handle: null })
  }
  return (
    <Section title="Map">
      <TipsContext.Provider value={mapTips('kind' in item)}>
        <Switch label="Locked" checked={!!item.locked} onChange={(on) => set('Change lock', 'locked', on)} />
        <Switch label="Selectable" checked={!item.unselectable} onChange={(on) => set('Change selection', 'unselectable', !on)} />
      </TipsContext.Provider>
    </Section>
  )
}

const Actions = ({ items }: { items: MenuItem[] }) => (
  <>
    <MenuButton iconOnly icon={Ellipsis} label="More" items={items} />
    <IconButton icon={X} label="Close" onClick={() => select([])} />
  </>
)

function Single({ id }: { id: Id }) {
  const project = useProject((current) => current)
  // Set by "Add notes"; afterwards the field stays while it is being emptied.
  const body = useRef<HTMLDivElement>(null)
  useChangedFigures(body)
  const [added, setAdded] = useState(false)
  const [riders, setRiders] = useState(false)
  const [forecast, setForecast] = useState(false)
  // The menu offers to delete the chosen point.
  useView((current) => current.handle)
  const isWorking = useResults().working === id
  const kind = kindOf(project, id)
  const item = itemOf(project, id)
  const drawn = project.features[id] ?? project.transitRoutes[id]
  if (!kind || !item) return null
  const ids = [id]
  const feature = project.features[id]
  const layer = project.layers[id]
  const isRidden = kind === 'transitRoute' || (feature?.type === 'point' && feature.role === 'stop')
  const hasRiders = isRidden && (riders || ridersOf(project, id) !== undefined)
  const canForecast = isShapes(layer) && layer.source.has.includes('polygon')
  const hasForecast = canForecast && (forecast || !!layer.source.forecast)
  const withBuffer = !!feature && hasBuffer(project, id)
  const hasNotes = drawn?.notes !== undefined
  if (hasNotes && !added) setAdded(true)
  const items = detailsMenu(ids, [
    ...(isRidden && !hasRiders ? [{ label: 'Add riders', icon: ChartNoAxesColumn, onSelect: () => setRiders(true) }] : []),
    ...(canForecast && !hasForecast ? [{ label: 'Add forecast', icon: TrendingUp, onSelect: () => setForecast(true) }] : []),
    ...(drawn && !hasNotes ? [{ label: 'Add notes', icon: StickyNote, onSelect: () => setAdded(true) }] : []),
  ])
  return (
    <>
      <div className="details-head">
        <Mark kind={kind} item={item} />
        {/* A new field for each thing, so typing never carries over. */}
        <div className="details-name">
          <NameField id={id} />
        </div>
        {kind === 'result' && !isWorking && <Button kind="quiet" onClick={() => analyzeAgain(id)}>New</Button>}
        {isWorking && <IconButton icon={CircleStop} label="Stop" onClick={() => stopResult(id)} />}
        <Actions items={items} />
        {isWorking && <Progress label="Loading" share={null} />}
      </div>
      <div ref={body} className="details-body">
        {kind === 'result' && <ResultDetails id={id} />}
        {kind === 'transitRoute' && <TransitRouteDetails id={id} />}
        {feature && (
          <div className="c-section">
            {feature.type === 'point' && (
              <>
                <TypeRow ids={ids} />
                {feature.role === 'stop' && <StopCodeRow ids={ids} />}
              </>
            )}
            {feature.type === 'polygon' && !feature.locked && <><StudyRow ids={ids} /><ZoneRow ids={ids} /></>}
            {feature.type === 'text' && <TextRow ids={ids} />}
            <Measures id={id} />
            {feature.type === 'polygon' && isStudyArea(project, id) && <AreaSummary area={feature} />}
            {isPath(feature) && <TransitRouteRow ids={ids} />}
            {feature.type === 'line' && <WalkLinkRow ids={ids} />}
          </div>
        )}
        {feature?.type === 'polygon' && hasService(feature) && <ZoneSection zone={feature} />}
        {withBuffer && <NearSection ids={ids} />}
        {isFeed(layer) ? <FeedDetails layer={layer} /> : isShapes(layer) && <LayerDetails layer={layer} withForecast={hasForecast} />}
        {(drawn || isShapes(layer)) && <LookSection ids={ids} />}
        {hasRiders && <RidersSection of={id} />}
        {feature?.type === 'point' && feature.role === 'stop' && <StopRoutes id={id} />}
        {feature?.type === 'point' && feature.role === 'stop' && usedBy(project).has(id) && <StopAround id={id} day={project.study.day} />}
        {(added || hasNotes) && drawn && <Notes ids={ids} focus={added && !hasNotes} />}
        {(layer || kind === 'result' || feature?.type === 'polygon') && <MapSection id={id} />}
        {withBuffer && <SourcesLink />}
      </div>
    </>
  )
}

const all = (project: Project, ids: readonly Id[], test: (project: Project, id: Id) => boolean) => ids.every((id) => test(project, id))

function Several({ ids }: Ids) {
  const project = useProject((current) => current)
  const routes = all(project, ids, (current, id) => id in current.transitRoutes)
  const points = all(project, ids, (current, id) => current.features[id]?.type === 'point')
  const paths = all(project, ids, (current, id) => isPath(current.features[id]))
  const polygons = all(project, ids, (current, id) => { const feature = current.features[id]; return feature?.type === 'polygon' && !feature.locked })
  const buffered = all(project, ids, hasBuffer)
  return (
    <>
      <div className="details-head">
        <h2>{ids.length} selected</h2>
        <Actions items={detailsMenu(ids)} />
      </div>
      <div className="details-body">
        {routes && <TransitRoutesDetails ids={ids} />}
        {(points || paths || polygons) && (
          <div className="c-section">
            {points && <TypeRow ids={ids} />}
            {paths && <TransitRouteRow ids={ids} />}
            {polygons && <ZoneRow ids={ids} />}
          </div>
        )}
        {buffered && <NearSection ids={ids} />}
        <LookSection ids={ids} />
        {buffered && ids.length <= MOST_TOGETHER && <SourcesLink />}
      </div>
    </>
  )
}

/** What is selected, in the right panel. */
export function Details({ ids }: Ids) {
  return ids.length === 1 ? <Single key={ids[0]} id={ids[0]!} /> : <Several ids={ids} />
}

