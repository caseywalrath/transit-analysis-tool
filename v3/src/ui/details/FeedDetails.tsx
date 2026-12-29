// What is in a transit feed: its dates, its transit routes and its stops.
import { ChevronLeft, Eye, EyeOff } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { routesAtStop, routeShown, thingAt, type OpenedFeed } from '../../feeds.ts'
import type { FeedRoute, FeedStop } from '../../data/feeds.ts'
import type { FeedFigures } from '../../engines/gtfs/figures.ts'
import { dashed, miles, whole } from '../../format.ts'
import { adaOf, setAda } from '../../project/ada.ts'
import { assignableRoutes } from '../../project/mapInteraction.ts'
import { feedKey, membershipOf, routeKey, setFeedNetwork, setMembership, stopKey, type FeedLayer } from '../../project/routes.ts'
import type { DayType, FeedSource } from '../../project/types.ts'
import { store } from '../../session.ts'
import { select } from '../../view.ts'
import { copyFeedRoute, copying, toggleFeedRoutes } from '../feedActions.ts'
import { FeedFailed, FeedMissing } from '../FeedFailed.tsx'
import { Button } from '../controls/Button.tsx'
import { DateField } from '../controls/DateField.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SOURCES } from '../../sources.ts'
import { SourceLink } from '../add/SourceLink.tsx'
import { DAYS } from '../days.ts'
import { useFeed, useFeeds, useFigures, useProject, useView } from '../hooks.ts'
import { openCostingAt } from '../link/linking.ts'
import { Badge } from '../list/Mark.tsx'
import { Bar, Hours } from '../schedule/bars.tsx'
import { FEED_PROBLEMS, feedWarnings, warnings } from '../warnings.ts'
import { DayTable, ridersRow } from './DayTable.tsx'
import { AdaSwitch, NetworkField } from './NetworkField.tsx'
import { NETWORK_OPTIONS } from './networks.ts'
import { LookSection } from './LookSection.tsx'
import { StopAround } from './StopAround.tsx'
import { Value } from './Value.tsx'

interface Shown { layer: FeedLayer; feed: OpenedFeed; figures: FeedFigures | null }

const isSame = (a: FeedSource['dates'], b: FeedSource['dates']) => DAYS.every(({ value }) => a[value] === b[value])
function Dates({ layer: { id, source }, feed: { range, busiest } }: Shown) {
  const set = (dates: FeedSource['dates']) => store.edit('Set dates', (draft) => { (draft.layers[id]!.source as FeedSource).dates = dates })
  return (
    <Section title="Dates" actions={!isSame(source.dates, busiest) && <Button kind="quiet" onClick={() => set(busiest)}>Reset</Button>}>
      {DAYS.map(({ value: day, label }) => (
        <Row key={day} label={label} htmlFor={`${id}-${day}`}>
          <DateField
            id={`${id}-${day}`} value={dashed(source.dates[day] ?? '')} min={range ? dashed(range.start) : undefined} max={range ? dashed(range.end) : undefined}
            onChange={(date) => set({ ...source.dates, [day]: date.replaceAll('-', '') || null })}
          />
        </Row>
      ))}
    </Section>
  )
}

function RouteRow({ layer, feed, route }: Omit<Shown, 'figures'> & { route: FeedRoute }) {
  const project = useProject((current) => current)
  const isHidden = layer.source.hiddenRouteIds?.includes(route.id)
  const EyeIcon = isHidden ? EyeOff : Eye
  const name = [route.number, route.name].filter(Boolean).join(' ')
  return (
    <div className={`row${isHidden ? ' row-muted' : ''}`}>
      <button type="button" className="row-main" onClick={() => select([layer.id], [feed.routeAt.get(route.id)!])}>
        <Badge route={routeShown(project, routeKey(layer.id, route.id))!} />
        <span className="row-name">{route.name || route.number}</span>
      </button>
      <button type="button" className="eye" data-on={isHidden || undefined} aria-label={`${isHidden ? 'Show' : 'Hide'} ${name}`} title={isHidden ? 'Show' : 'Hide'} onClick={() => toggleFeedRoutes(layer.id, [route.id], !isHidden)}>
        <EyeIcon size={14} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  )
}

/** The feed as a whole. */
function Whole({ layer, feed, figures }: Shown) {
  const pair = useProject(({ costing }) => costing)
  const from = pair && (['existing', 'proposed'] as const).find((name) => pair[name]?.layerId === layer.id)
  // The dates of one from the costing tool only stand for its kinds of days.
  const found = feedWarnings(layer.source, from ? null : feed.range, figures)
  return (
    <>
      {found.length > 0 && <div className="c-section">{found.map((text) => <Notice key={text} kind="warn" text={text} />)}</div>}
      <div className="c-section"><NetworkField values={[layer.source.network ?? 'both']} onChange={(change) => store.edit('Set network', (draft) => setFeedNetwork(draft, layer.id, change(layer.source.network ?? 'both')))} /></div>
      {!from && <Dates layer={layer} feed={feed} figures={figures} />}
      <LookSection ids={[layer.id]} />
      {feed.problems.length > 0 && (
        <Section title="Problems">
          {feed.problems.map(({ problem, count }) => <Value key={problem} label={FEED_PROBLEMS[problem]}>{whole(count)}</Value>)}
        </Section>
      )}
      {from && <div className="c-section links"><button type="button" className="link" onClick={() => openCostingAt('route', pair, from)}>Costing tool</button></div>}
      {layer.source.from && (
        <div className="c-section links">
          <SourceLink {...SOURCES.mobilityDatabase} />
          {layer.source.from.license && <SourceLink name="License" link={layer.source.from.license} />}
        </div>
      )}
    </>
  )
}

const number = (value: number | null | undefined) => (value ? whole(value) : '')
function CopyButton({ layerId, routeId }: { layerId: string; routeId: string }) {
  const { key, failed } = useSyncExternalStore(copying.subscribe, copying.get)
  const isThis = key === routeKey(layerId, routeId)
  return (
    <>
      <div className="add-actions"><Button disabled={isThis && !failed} onClick={() => void copyFeedRoute(layerId, routeId)}>Edit a copy</Button></div>
      {isThis && failed && <Notice kind="error" text={warnings.copyFailed} />}
    </>
  )
}

type Routes = { layer: FeedLayer; routes: readonly FeedRoute[] }
function Paratransit({ layer, routes }: Routes) {
  const project = useProject((current) => current)
  return <AdaSwitch values={routes.map(({ id, mode }) => adaOf(project, routeKey(layer.id, id), mode))} onChange={(status) => store.edit('Set ADA paratransit', (draft) => { for (const { id, mode } of routes) setAda(draft, routeKey(layer.id, id), mode, status) })} />
}
/** Of those that nothing here stands in for. */
function Memberships({ layer, routes }: Routes) {
  const project = useProject((current) => current)
  const keys = assignableRoutes(project, routes.map(({ id }) => routeKey(layer.id, id)))
  if (!keys.length) return null
  return (
    <>
      <NetworkField canBeNone values={keys.map((key) => membershipOf(project, key))} onChange={(change) => store.edit('Set network', (draft) => { for (const key of keys) setMembership(draft, key, change(membershipOf(draft, key))) })} />
      <Paratransit layer={layer} routes={routes.filter(({ id }) => keys.includes(routeKey(layer.id, id)))} />
    </>
  )
}

function OneRoute({ layer, feed, figures, route }: Shown & { route: FeedRoute }) {
  const project = useProject((current) => current)
  const key = routeKey(layer.id, route.id)
  const found = figures?.routes[route.id]
  const by = (make: (day: DayType) => number | null | undefined) => (day: DayType) => number(make(day))
  const instead = project.order.flatMap((id) => (project.transitRoutes[id]?.replaces?.includes(key) ? [project.transitRoutes[id]] : []))
  return (
    <>
      <div className="c-section">
        <div className="feed-title"><Badge route={routeShown(project, key)!} /><h3>{route.name || route.number}</h3></div>
        {found && (
          <>
            <div className="sch-days">
              {DAYS.map(({ value, label }) => found.trips[value] > 0 && (
                <div key={value} className="sch-day"><span className="c-row-label">{label}</span><Bar bands={found.bands[value]} /></div>
              ))}
              <Hours />
            </div>
            <DayTable rows={[
              { label: 'Trips', cell: by((day) => found.trips[day]) },
              { label: 'Every', cell: (day) => (found.every[day] === null ? '' : `${whole(found.every[day])} min`) },
              ridersRow(key),
            ]} />
            <div className="feed-values">
              <Value label="Length">{miles(found.miles)}</Value>
              <Value label="Run time">{`${whole(found.runMinutes)} min`}</Value>
            </div>
          </>
        )}
        {instead.length > 0
          ? <Value label="Network">{NETWORK_OPTIONS.find(({ value }) => value === membershipOf(project, key))?.label ?? 'None'}</Value>
          : <Memberships layer={layer} routes={[route]} />}
        {instead.length > 0 && membershipOf(project, key) && <Paratransit layer={layer} routes={[route]} />}
        <CopyButton layerId={layer.id} routeId={route.id} />
      </div>
      {instead.length > 0 && (
        <Section title="Replaced by">
          {instead.map((one) => (
            <button key={one.id} type="button" className="row" onClick={() => select([one.id])}><Badge route={one} /><span className="row-name">{one.name}</span></button>
          ))}
        </Section>
      )}
    </>
  )
}

function OneStop({ layer, feed, figures, stop }: Shown & { stop: FeedStop }) {
  const day = useProject(({ study }) => study.day)
  const trips = figures?.stops[stop.id]
  return (
    <>
      <div className="c-section">
        <div className="feed-title"><h3>{stop.name}</h3></div>
        {stop.code && <Value label="Stop code">{stop.code}</Value>}
        {trips && <DayTable rows={[{ label: 'Trips', cell: (day) => number(trips[day]) }, ridersRow(stopKey(layer.id, stop.id))]} />}
      </div>
      <Section title="Transit routes">
        {routesAtStop(layer, feed, stop).map((key) => <RouteRow key={key} layer={layer} feed={feed} route={feed.routes[feed.routeAt.get(feedKey(key)!.id)!]!} />)}
      </Section>
      <StopAround id={stopKey(layer.id, stop.id)} day={day} />
    </>
  )
}

export function FeedDetails({ layer }: { layer: FeedLayer }) {
  const feed = useFeed(layer)
  const hasFailed = useFeeds().failed[layer.source.fileId]
  const [figures = null] = useFigures([layer])
  const shapes = useView((current) => current.shapes)
  if (feed === null) return <FeedMissing id={layer.id} />
  if (hasFailed) return <FeedFailed layer={layer} />
  if (!feed) return <div className="c-section"><Progress label="Loading" share={null} /></div>
  const chosen = shapes.flatMap((shape) => thingAt(feed, shape) ?? [])
  if (!chosen.length) return <Whole layer={layer} feed={feed} figures={figures} />
  const [one] = chosen
  return (
    <>
      <div className="feed-back"><button type="button" className="row" onClick={() => select([layer.id])}><ChevronLeft size={16} strokeWidth={1.75} aria-hidden /><span className="row-name">{layer.name}</span></button></div>
      {chosen.length > 1
        ? (<>
          <div className="c-section"><Memberships layer={layer} routes={chosen.flatMap((each) => (each.kind === 'route' ? [each.route] : []))} /></div>
          <Section title={`${chosen.length} selected`}>
            {chosen.map((each) => (each.kind === 'route'
              ? <RouteRow key={`/${each.route.id}`} layer={layer} feed={feed} route={each.route} />
              : <button key={`#${each.stop.id}`} type="button" className="row" onClick={() => select([layer.id], [feed.stopAt.get(each.stop.id)!])}><span className="row-name">{each.stop.name}</span></button>))}
          </Section>
        </>)
        : one!.kind === 'route'
          ? <OneRoute key={one!.route.id} layer={layer} feed={feed} figures={figures} route={one!.route} />
          : <OneStop key={one!.stop.id} layer={layer} feed={feed} figures={figures} stop={one!.stop} />}
      {!figures && <Progress label="Loading" share={null} />}
    </>
  )
}
