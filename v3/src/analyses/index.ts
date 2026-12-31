// The analyses: what each is called, what it starts with, and the question that its answer depends on.
import type { Both } from '../data/answering.ts'
import type { AdaQuestion } from '../data/adaArea.ts'
import { isBoth } from '../data/answering.ts'
import type { CoverageQuestion, ProfileQuestion, ReachQuestion } from '../data/answers.ts'
import type { CostQuestion } from '../data/costs.ts'
import type { DemandQuestion, FieldAsked } from '../data/demand.ts'
import type { CommutesQuestion, ConnectionsQuestion } from '../data/connections.ts'
import type { DrawnRuns, EquityQuestion } from '../data/equity.ts'
import type { FrequencyQuestion } from '../data/frequency.ts'
import type { ComminglingQuestion } from '../data/commingling.ts'
import type { MicrotransitQuestion, ZoneTrips } from '../data/microtransit.ts'
import type { ParatransitQuestion } from '../data/paratransit.ts'
import type { DrawnRidden, RidershipQuestion } from '../data/ridership.ts'
import type { Along } from '../data/segments.ts'
import type { DrawnConnecting, RouteReachQuestion } from '../data/routeReach.ts'
import type { StopQuestion, StopsQuestion } from '../data/stops.ts'
import type { TimesQuestion } from '../data/times.ts'
import type { DrawnRoute, OftenAsked, StopNears } from '../data/transit.ts'
import { startsOf, type DrawnPattern } from '../engines/gtfs/drawn.ts'
import { everyOfRoute, partsAsHours, type Hours } from '../engines/frequency.ts'
import { runsOf as serviceRuns, USUAL_ADA } from '../engines/serviceHours.ts'
import { FT_PER_MI, lengthMi } from '../engines/paths.ts'
import { bandsOn, DAY_TYPES, DAYS_A_WEEK, tripsOn } from '../engines/schedule.ts'
import { placesOn } from '../engines/segments.ts'
import { pointAlong } from '../engines/stopPlacing.ts'
import { adaOf } from '../project/ada.ts'
import { adaRulesOf, assumed, limitsOf, ridingOf, vehicleRulesOf, zoneDemandOf } from '../project/assumptions.ts'
import { aroundOf, aroundRoute, delaysOf, stopIdsOf, usualRule, walkedWays, waysOf, type Around, type RuleFor, type Ways } from '../project/around.ts'
import { linkedCosts } from '../project/costing.ts'
import { geographyOf, type Geography, type PlaceAsked } from '../project/geography.ts'
import { censusFor } from '../project/forecast.ts'
import { designOf, leastPlaces, microtransitZones, patternOf, placesOf, runs, serviceFor, waitFor, zonesOf } from '../project/microtransit.ts'
import { weekdayAda } from '../engines/commingling.ts'
import { USUAL_ZONE } from '../engines/microtransit.ts'
import { agencyOf, growthOf } from '../project/paratransit.ts'
import { usedBy, visibleIds } from '../project/items.ts'
import { isPath } from '../project/shape.ts'
import { hasBuffer, kindOfMode, milesOf, nearOf, USUAL_WITHIN } from '../project/near.ts'
import { countedIn } from '../project/riders.ts'
import type { SettingsId } from '../project/settings.ts'
import { drawnParts, hasStops, linesOf, partsOf, patternOut, runsOf } from '../project/network.ts'
import { isRidden, ridesFor, splitOf, USUAL_MINUTES } from '../project/flows.ts'
import { chosenIn, chosenRoutes, feedKey, hasRoutes, hasTwoNetworks, isFeed, isInNetwork, isThere, membershipOf, networkMeant, NETWORKS, stopsIn, type Chosen, type FeedPart } from '../project/routes.ts'
import { costRouteOf, drawingsOf, isClosed, patternsOf, runMinutesOf, scheduleOf, speedOf, stopsOf, tripPath } from '../project/transit.ts'
import { placeFtOf } from '../project/transfers.ts'
import type { AdaInputs, AnalysisKind, DayType, Feature, Id, LngLat, NearRule, NetworkName, Project, ReachByTransit, Result, ResultOf, RoutesChosen, RoutesOfOne, ServiceMetric, StopKey, Study, TimesMeasure, TransitRoute, ZoneService } from '../project/types.ts'

interface Questions { adaArea: AdaQuestion; paratransit: ParatransitQuestion; microtransit: MicrotransitQuestion; commingling: ComminglingQuestion; flows: CommutesQuestion; areaProfile: ProfileQuestion; coverage: CoverageQuestion; reach: ReachQuestion; equity: EquityQuestion; demand: DemandQuestion; routeReach: RouteReachQuestion; times: TimesQuestion; frequency: FrequencyQuestion; cost: CostQuestion; ridership: RidershipQuestion; stops: StopsQuestion }
type Start<K extends AnalysisKind> = Omit<ResultOf<K>, 'id' | 'name' | 'kind' | 'inputsHash' | 'output'>
export interface Analysis<K extends AnalysisKind> {
  name: string
  /** What it starts with, given the keys of what is selected. Null when the project has nothing it could be about. */
  start: (project: Project, selected: readonly string[]) => Start<K> | null
  /** Everything the answer depends on. Null when nothing is chosen. */
  ask: (project: Project, result: ResultOf<K>) => Questions[K] | Both<Questions[K]> | null
}

/** What something can be measured around: anything but text. */
export function isPlace(project: Project, key: string): boolean {
  const inFeed = feedKey(key)
  if (inFeed) return isFeed(project.layers[inFeed.layerId])
  return key in project.transitRoutes || (key in project.features && project.features[key]!.type !== 'text')
}
export const isRoute = (project: Project, key: string): boolean => isThere(project, key, 'route')
export const isPoint = (project: Project, key: string): boolean => isThere(project, key, 'stop')
export const isStop = (project: Project, key: string): boolean => {
  if (feedKey(key)) return isPoint(project, key)
  const point = project.features[key]
  return point?.type === 'point' && (point.role === 'stop' || usedBy(project).has(key))
}
const listed = (project: Project, test: (project: Project, id: Id) => boolean) => project.order.filter((id) => test(project, id))
/** Drawings and stops that no transit route uses. */
const isOnItsOwn = (project: Project, id: Id) => isPlace(project, id) && !usedBy(project).has(id)
const some = (keys: readonly string[]) => (keys.length ? [...keys] : null)
/** Those selected, or all. What was replaced or will go says that it is about the existing network, and with what comes instead, about both. */
function routesFrom(project: Project, selected: readonly string[]): RoutesChosen {
  const routes = some(selected.filter((key) => isRoute(project, key)))
  // One that others stand in for everywhere is in no network, and still means itself.
  if (!routes || !hasTwoNetworks(project) || routes.some((key) => !membershipOf(project, key))) return { routes: routes ?? 'all' }
  const [isExisting, isProposed] = NETWORKS.map((network) => routes.every((key) => isInNetwork(project, key, network)))
  return { routes, ...(!isProposed && { network: isExisting ? 'existing' : 'compare' }) }
}
const ofOne = ({ routes, network }: RoutesChosen): RoutesOfOne => ({ routes, ...(network === 'existing' && { network }) })
/** Asks about the network that is meant, or the same about both. Null without any transit route. */
function perNetwork<Question>(project: Project, { routes, network }: RoutesChosen, ask: (chosen: Chosen, side?: NetworkName) => Question): Question | Both<Question> | null {
  const isAny = ({ drawn, feeds }: Chosen) => drawn.length > 0 || feeds.length > 0
  const meant = networkMeant(project, network)
  if (meant !== 'compare') {
    const chosen = chosenRoutes(project, routes, meant)
    return isAny(chosen) ? ask(chosen) : null
  }
  const [existing, proposed] = NETWORKS.map((one) => chosenIn(project, routes, one)) as [Chosen, Chosen]
  return isAny(existing) || isAny(proposed) ? { existing: ask(existing, 'existing'), proposed: ask(proposed, 'proposed') } : null
}
/** How far is near a stop of a feed. */
function nearsOf(project: Project, ruleFor: (kind: 'bus' | 'rail') => NearRule): StopNears {
  const nearOf = (kind: 'bus' | 'rail') => {
    const rule = ruleFor(kind)
    return { miles: milesOf(rule, project.study.walking.speedMph), delays: rule.along === 'straight' ? null : delaysOf(project, rule.minutes !== undefined) }
  }
  return { bus: nearOf('bus'), rail: nearOf('rail') }
}
const waysFor = (project: Project, arounds: readonly Around[], near: StopNears | undefined): Ways => (near?.bus.delays || near?.rail.delays ? walkedWays(project) : waysOf(project, arounds))

const areaProfile: Analysis<'areaProfile'> = {
  name: 'Area Profile',
  start(project, selected) {
    const { areaId } = project.study
    const ids = some(selected.filter((key) => isPlace(project, key))) ?? some(areaId ? [areaId] : []) ?? some(listed(project, ({ transitRoutes }, id) => id in transitRoutes)) ?? some(listed(project, isOnItsOwn))
    // With only a feed there is everything to choose from, and nothing to begin with.
    return ids || hasRoutes(project) ? { inputs: { ids: ids ?? [] }, shade: 'residents' } : null
  },
  ask(project, { inputs: { ids, near, whole, future, overTime, geography } }) {
    const ruleFor: RuleFor = near ? () => near : usualRule(project)
    const things = ids.filter((id) => isPlace(project, id)).map((id) => ({ id, around: feedKey(id) ? null : aroundOf(project, [id], ruleFor, whole) }))
    const routes = things.flatMap(({ id }) => (feedKey(id)?.kind === 'route' ? [id] : []))
    const feeds = things.some(({ around }) => !around) ? { feeds: chosenRoutes(project, routes).feeds, stops: stopsIn(project, ids), near: nearsOf(project, ruleFor), ...(whole && { whole }) } : null
    const mapped = overTime || !geography ? null : geographyOf(project, geography)
    if (geography && !overTime && !mapped) return null
    // What was is not compared with a forecast.
    return things.length ? { things, feeds, ways: waysFor(project, things.flatMap(({ around }) => around ?? []), feeds?.near), census: censusFor(project, overTime ? null : future), ...(overTime && { overTime }), ...(mapped && { geography: mapped as ProfileQuestion['geography'] & {} }) } : null
  },
}

/** The part of the day at noon, when the frequency is what a transit route runs without a rush. */
export const middayOf = ({ dayParts }: Pick<Study, 'dayParts'>): string => dayParts.findLast(({ from }) => from <= 720)!.name
/** When the parts of the day with the morning and the evening rush are. One part can hold both. */
export function peaksOf(study: Pick<Study, 'dayParts'>): Hours[] {
  const parts = partsAsHours(partsOf(study))
  return parts.filter((part) => PEAK_TIMES.some((at) => at >= part.from && at < part.to))
}
/** 7:30 a.m. and 4:30 p.m., which the usual peaks are around. */
const PEAK_TIMES = [450, 990]
/** A part of the day by its name. Null for any time. */
export function hoursOf(study: Study, time: string | undefined): Hours | null {
  const at = study.dayParts.findIndex(({ name }) => name === time)
  return at < 0 ? null : partsAsHours(partsOf(study))[at] ?? null
}
/** What a drawn transit route runs on a day, and what is near it. */
function drawnRoute(project: Project, route: TransitRoute, day: DayType, ruleFor: RuleFor): DrawnRoute {
  const patterns = patternsOf(route)
  const lines = linesOf(project, route, day, true)
  const has = hasStops(route)
  return {
    id: route.id, lines, stops: [...new Set(lines.flatMap(({ stops: own }) => own))].flatMap((id) => { const point = project.features[id]; return point?.type === 'point' ? [{ id, at: point.at }] : [] }),
    around: aroundRoute(project, route, stopIdsOf(project, patterns), [], ruleFor),
    along: has ? [] : patterns.map((pattern) => ({ bands: bandsOn(scheduleOf(route, pattern), day), around: aroundRoute(project, route, [], [pattern], ruleFor) })),
    isUntimed: patterns.every((pattern) => !Object.values(scheduleOf(route, pattern)).flat().length),
  }
}
/** The question of how often the chosen transit routes leave each stop, with what walking there has to go by. */
function oftenAsked(project: Project, { drawn: chosen, feeds: parts }: Chosen, { day = project.study.day, time }: { day?: DayType; time?: string }, ruleFor: RuleFor): { transit: OftenAsked; ways: Ways } {
  const drawn = chosen.map((route) => drawnRoute(project, route, day, ruleFor))
  const feeds = parts.length ? { feeds: parts, near: nearsOf(project, ruleFor) } : null
  return {
    transit: { drawn, feeds, day, parts: partsOf(project.study), hours: hoursOf(project.study, time) },
    ways: waysFor(project, drawn.flatMap(({ around, along }) => [around, ...along.map((one) => one.around)]), feeds?.near),
  }
}
const coverage: Analysis<'coverage'> = {
  name: 'Service Levels',
  start(project, selected) {
    const areaId = areaFrom(project, selected) ?? project.study.areaId
    return hasRoutes(project) ? { inputs: { ...routesFrom(project, selected), ...(areaId && { areaId }), time: middayOf(project.study) } } : null
  },
  ask(project, { inputs: { areaId, near, future, metric, target, time, ...inputs } }) {
    const usual = usualRule(project)
    const area = areaId ? project.features[areaId] : undefined
    const day = inputs.day ?? project.study.day
    // The time only matters to how often something comes.
    const isAllDay = !!metric && metric !== 'frequency' && metric !== 'standard'
    const [first, ...others] = metric === 'days' ? DAY_TYPES : [day]
    return perNetwork(project, inputs, (chosen) => {
      const askedOn = (one: DayType) => oftenAsked(project, chosen, { day: one, ...(time && !isAllDay && { time }) }, (kind, id) => (kind === 'point' ? undefined : near?.[kind]) ?? usual(kind, id))
      return {
        ...askedOn(first!), ...(metric && metric !== 'frequency' && { metric }), ...(metric === 'standard' && target && { target }),
        ...(isAllDay && { streets: { ...runsAsked(project, chosen, day, metric), more: others.map((one) => askedOn(one).transit) } }),
        area: area?.type === 'polygon' ? area.parts : null, census: censusFor(project, future),
      }
    })
  },
}

/** The trips along the paths of the chosen transit routes. */
const runsAsked = (project: Project, { drawn, feeds }: Chosen, day: DayType, metric: ServiceMetric | undefined) => ({
  drawn: drawn.flatMap((route) => metric === 'days'
    ? DAY_TYPES.flatMap((type) => runsOf(project, route, type).map((run) => ({ ...run, days: [type] })))
    : runsOf(project, route, day)),
  feeds, day, ...(metric && { metric }),
})

const adaArea: Analysis<'adaArea'> = {
  name: 'Paratransit',
  // The study area is often smaller than the network, so it does not limit this one until someone says so.
  start: (project, selected) => (hasRoutes(project) ? { inputs: routesFrom(project, selected) } : null),
  ask(project, { inputs: { routes, network, miles = agencyOf(project.study).miles, wasMiles = miles, ...inputs } }) {
    const found = perNetwork(project, { routes, ...(network && { network }) }, (chosen, side) => adaAsked(project, chosen, { ...inputs, miles: side === 'existing' ? wasMiles : miles }))
    return found && !isBoth(found) && wasMiles !== miles ? { existing: { ...found, miles: wasMiles }, proposed: found } : found
  },
}
function adaAsked(project: Project, { drawn, feeds }: Chosen, { basis, miles, gapSqMi = USUAL_ADA.gapSqMi, breakMin = USUAL_ADA.breakMin, areaId, future }: Omit<AdaInputs, 'routes' | 'network' | 'miles'> & { miles: number }): AdaQuestion {
  const area = areaId ? project.features[areaId] : undefined
  const peaks = peaksOf(project.study)
  const stationsOf = (ids: readonly Id[]) => ids.flatMap((id): LngLat[] => { const point = project.features[id]; return point?.type === 'point' ? [point.at] : [] })
  return {
    drawn: drawn.map((route) => {
      const patterns = patternsOf(route)
      return {
        id: route.id, ada: adaOf(project, route.id, route.mode), kind: kindOfMode(route.mode) === 'bus' ? 'bus' : 'rail',
        isUntimed: patterns.every((pattern) => DAY_TYPES.every((day) => !bandsOn(scheduleOf(route, pattern), day).length)),
        patterns: patterns.map((pattern) => {
          const minutes = runMinutesOf(project, route, pattern)
          const runs = (day: DayType) => serviceRuns(startsOf(bandsOn(scheduleOf(route, pattern), day)).map((start) => ({ start, end: start + minutes })), breakMin)
          return { path: [...tripPath(project, pattern)], stations: stationsOf(stopsOf(project, pattern)), runs: { weekday: runs('weekday'), saturday: runs('saturday'), sunday: runs('sunday') } }
        }),
      }
    }),
    feeds, ada: Object.fromEntries(feeds.flatMap(({ layerId }) => { const layer = project.layers[layerId]; return isFeed(layer) && layer.source.ada ? [[layerId, sorted(layer.source.ada)]] : [] })),
    hours: basis === 'all' ? null : peaks, peaks, miles, gapSqMi, breakMin,
    area: area?.type === 'polygon' ? area.parts : null, census: censusFor(project, future),
  }
}
/** The same whichever was set first, so that it is the same question. */
const sorted = <T,>(record: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : 1)))

const paratransit: Analysis<'paratransit'> = {
  name: 'Paratransit',
  // Its trips were counted on all of the network, whatever is selected.
  start: (project) => (hasRoutes(project) ? { inputs: { routes: 'all' }, shows: 'cost', who: 'walking' } : null),
  ask(project, { inputs: { routes, network, miles, keepsRiders, growth: _, year: __, ...inputs } }) {
    const { miles: today } = agencyOf(project.study)
    const [all, chosen] = [chosenRoutes(project, 'all', networkMeant(project, 'existing')), network === 'compare' ? chosenIn(project, routes, 'proposed') : chosenRoutes(project, routes, networkMeant(project, network))]
    if (!chosen.drawn.length && !chosen.feeds.length) return null
    const [base, scenario] = [adaAsked(project, all, { ...inputs, miles: today }), adaAsked(project, chosen, { ...inputs, miles: miles ?? today })]
    const isSame = JSON.stringify(base) === JSON.stringify(scenario)
    return { base, scenario: isSame ? null : scenario, keepsRiders: !isSame && !!keepsRiders }
  },
}

const flows: Analysis<'flows'> = {
  name: 'Commute Flows',
  start(project, selected) {
    const areaId = areaFrom(project, selected) ?? project.study.areaId
    // Without a polygon, a city or the area around the network can be chosen first.
    return { inputs: { ...(areaId && { areaId }), show: 'home', lines: 'all' } }
  },
  // The answer has every direction and pay, so neither is part of the question.
  ask(project, { inputs: { areaId, show, between = [], split, minutes = USUAL_MINUTES, ...inputs } }) {
    const area = areaId ? project.features[areaId] : undefined
    const transitOf = ({ drawn, feeds }: Chosen, { day = project.study.day, from, to }: ReachByTransit) => ({ drawn: drawnParts(project, drawn, day), feeds, day, from, to, mph: project.study.walking.speedMph, riding: ridingOf(project.study) })
    if (show !== 'connections') {
      if (area?.type !== 'polygon') return null
      const asked = { area: area.parts, year: project.study.census.year }
      if (!isRidden(inputs.lines)) return asked
      const rides = ridesFor(inputs)
      const network = networkMeant(project, rides.network)
      const chosen = chosenRoutes(project, rides.routes, network === 'compare' ? 'proposed' : network)
      return { ...asked, links: { side: show === 'home' ? 'home' : 'work', area: { id: area.id, name: area.name, parts: area.parts }, minutes, transit: transitOf(chosen, rides) } }
    }
    const parts = splitOf({ between, ...(split && { split }) })
    const cities = parts.flatMap((id) => { const one = project.features[id]; return one?.type === 'polygon' ? one.parts : [] })
    const polygons = between.filter((id) => !parts.includes(id)).flatMap((id) => { const one = project.features[id]; return one?.type === 'polygon' ? [{ id, name: one.name, parts: one.parts }] : [] })
    const within = cities.length ? cities : null
    if (!within && polygons.length < 1) return null
    // How many commutes there are says nothing of transit.
    if (inputs.lines === 'all' && !inputs.transit) return { within, polygons, minutes: 0, transit: null }
    const transit = ridesFor(inputs)
    return perNetwork(project, transit, (chosen): ConnectionsQuestion => ({ within, polygons, minutes, transit: transitOf(chosen, transit) }))
  },
}

const microtransit: Analysis<'microtransit'> = {
  name: 'Microtransit',
  start(project, selected) {
    const { areaId } = project.study
    const zones = some(zonesOf(project, selected).map(({ id }) => id)) ?? some(microtransitZones(project)) ?? some(areaId ? [areaId] : [])
    return zones || Object.values(project.features).some(({ type }) => type === 'polygon') ? { inputs: { zones: zones ?? [], hours: { ...USUAL_ZONE.hours } } } : null
  },
  ask: (project, { inputs }) => zonesAsked(project, inputs),
}
function zonesAsked(project: Project, { zones: ids, future, ...shared }: ResultOf<'microtransit'>['inputs']): MicrotransitQuestion | null {
  const zones = zonesOf(project, ids).map((zone) => ({ ...zone, service: serviceFor(project, zone.id, shared) }))
  if (!zones.some(({ service }) => runs(service))) return null
  const demand = zoneDemandOf(project.study)
  const promised = (service: ZoneService) => {
    const { leastVehicles } = designOf(service)
    // With one seat, nobody rides with anyone else.
    return { hours: service.hours, shortDetours: !service.alone && !service.longDetours, seats: service.alone ? 1 : vehicleRulesOf(project.study).seats, averageWait: waitFor(service), leastVehicles: service.vehicles ? 1 : leastVehicles, ...(service.vehicles && { vehicles: service.vehicles }) }
  }
  const going = ({ parts, service }: (typeof zones)[number]): ZoneTrips => {
    const pattern = patternOf(service)
    const [low, typical, high] = demand.per1000
    const { per1000 } = service
    // The other cases stay as far from a typed rate as they are from the usual one.
    return { pattern, places: placesOf(project, parts, service).map(({ at }) => at), ...(per1000 !== undefined && { per1000: [(per1000 * low) / typical, per1000, (per1000 * high) / typical] }) }
  }
  if (zones.some((zone) => runs(zone.service) && going(zone).places.length < leastPlaces(patternOf(zone.service)))) return null
  // Said once for all zones, and again only for one that runs in another way.
  const most = promised((zones.find(({ zone }) => !zone) ?? zones[0]!).service)
  const { hours, ...rules } = most
  return {
    zones: zones.map((zone) => { const own = promised(zone.service); return { id: zone.id, parts: zone.parts, trips: going(zone), ...(JSON.stringify(own) !== JSON.stringify(most) && { own }) } }),
    hours, demand, rules: { ...vehicleRulesOf(project.study), ...rules }, census: censusFor(project, future),
  }
}

const commingling: Analysis<'commingling'> = {
  name: 'Paratransit',
  start(project, selected) {
    const { areaId } = project.study
    const zone = zonesOf(project, selected)[0]?.id ?? microtransitZones(project)[0] ?? areaId
    return zone || Object.values(project.features).some(({ type }) => type === 'polygon') ? { inputs: { zones: zone ? [zone] : [], hours: { ...USUAL_ZONE.hours } } } : null
  },
  ask(project, { inputs: asked }) {
    const { adaTrips, growth: _, year: __, ...inputs } = asked
    const { study } = project
    const { trips, miles } = agencyOf(study)
    const zoned = zonesAsked(project, { ...inputs, zones: inputs.zones.slice(0, 1) })
    if (!zoned || (trips === null && adaTrips === undefined)) return null
    const { zones: [zone], ...service } = zoned
    const today = chosenRoutes(project, 'all', networkMeant(project, 'existing'))
    return {
      ...service, zone: zone!, ada: today.drawn.length || today.feeds.length ? adaAsked(project, today, { ...(inputs.future !== undefined && { future: inputs.future }), miles }) : null,
      adaRules: adaRulesOf(study), perWeekday: trips === null ? null : weekdayAda(trips, study.cost.days) * growthOf(asked, study), typed: adaTrips ?? null,
    }
  },
}

const reach: Analysis<'reach'> = {
  name: 'Travel Times',
  start(project, selected) {
    const chosen = selected.filter((key) => isPoint(project, key))
    const visible = visibleIds(project)
    const own = listed(project, (_, id) => isPoint(project, id) && isOnItsOwn(project, id) && visible.has(id))
    const ids = some(chosen) ?? some(own.length > 10 ? own.slice(0, 1) : own) ?? some(listed(project, isPoint).slice(0, 1))
    // Without any, the setup offers to add one.
    return { inputs: { ids: ids ?? [], minutes: [5, 10, 15] } }
  },
  ask(project, { inputs: { ids, to: isTo, minutes, transit, future } }) {
    const { walking: { speedMph }, day } = project.study
    const places = ids.filter((id) => isPoint(project, id)).map((id) => { const point = project.features[id]; return { id, at: point?.type === 'point' ? point.at : null } })
    if (!places.length || !minutes.length) return null
    const limits = [...new Set(minutes)].sort((a, b) => a - b).map((one) => ({ minutes: one, miles: milesOf({ along: 'streets', minutes: one }, speedMph) }))
    const onFoot = { places, stops: stopsIn(project, ids), limits, transit: null, delays: delaysOf(project, true), ways: walkedWays(project), census: censusFor(project, future) }
    if (!transit) return onFoot
    const { day: on = day, from, to, only } = transit
    // Without any transit route there is no answer, since one on foot would look like one by transit.
    return perNetwork(project, transit, ({ drawn, feeds }): ReachQuestion => ({ ...onFoot, ...(isTo && { to: isTo }), transit: { drawn: drawnParts(project, drawn, on), feeds, day: on, from, to, mph: speedMph, riding: ridingOf(project.study), ...(only && { only }) } }))
  },
}

/** What a drawn transit route runs in a week, and what is near each place it passes. */
function drawnRuns(project: Project, route: TransitRoute, places: EquityQuestion['places'], ruleFor: RuleFor): DrawnRuns {
  const patterns = patternsOf(route)
  const has = hasStops(route)
  const trips = patterns.flatMap((pattern) => { const minutes = runMinutesOf(project, route, pattern); return startsOf(bandsOn(scheduleOf(route, pattern), 'weekday')).map((start) => ({ start, end: start + minutes })) })
  const [first, last] = [Math.min(...trips.map(({ start }) => start)), Math.max(...trips.map(({ end }) => end))]
  return {
    id: route.id, paths: patterns.map((pattern) => [...tripPath(project, pattern)]),
    span: trips.length ? (last - first) / 60 : null, ...(route.replaces && trips.length && { from: first / 60 }),
    runs: patterns.flatMap((pattern) => {
      const trips = DAY_TYPES.reduce((sum, day) => sum + tripsOn(bandsOn(scheduleOf(route, pattern), day)) * DAYS_A_WEEK[day], 0)
      if (!trips) return []
      const passed = has ? [...new Set(stopsOf(project, pattern).slice(0, -1))].map((id) => [`${kindOfMode(route.mode)} ${id}`, [id]] as const) : [[pattern.id, []] as const]
      for (const [key, stopIds] of passed) places[key] ??= aroundRoute(project, route, stopIds, [pattern], ruleFor)
      return [{ trips, places: passed.map(([key]) => key) }]
    }),
  }
}
const equity: Analysis<'equity'> = {
  name: 'Service Equity',
  start: (project, selected) => (hasRoutes(project) ? { inputs: { ...routesFrom(project, selected), ...(hasTwoNetworks(project) && { network: 'compare' }) } } : null),
  ask(project, { inputs: { future, geography, ...inputs } }) {
    const ruleFor = usualRule(project)
    const mapped = geography ? geographyOf(project, geography) : null
    if (geography && !mapped) return null
    return perNetwork(project, inputs, (chosen): EquityQuestion => {
      const places: EquityQuestion['places'] = {}
      const drawn = chosen.drawn.map((route) => drawnRuns(project, route, places, ruleFor))
      const near = nearsOf(project, ruleFor)
      // What an hour costs plays no part.
      const cost = costAsked(project, chosen, 1)
      return { drawn, places, near, ways: waysFor(project, Object.values(places), chosen.feeds.length ? near : undefined), cost, lowIncome: project.study.lowIncome, census: censusFor(project, future), ...(mapped && { geography: mapped }) }
    })
  },
}

/** A polygon chosen by itself, including the active study area. */
const areaFrom = (project: Project, selected: readonly string[]): Id | undefined =>
  (selected.length === 1 && project.features[selected[0]!]?.type === 'polygon' ? selected[0] : undefined)
interface MapOf { areaId?: Id | undefined; around?: Id[] | undefined; within?: NearRule | undefined; buffers?: true | undefined; separate?: true | undefined }
/** Points and lines are looked at as far as their buffers reach, and anything else 1 mile. Only distances that differ stay with each of them. */
function withBuffers(project: Project, around: Id[]): MapOf {
  if (!around.every((id) => hasBuffer(project, id))) return { around }
  const [rule, ...others] = around.map((id) => nearOf(project, id))
  return { around, ...(others.every((one) => JSON.stringify(one) === JSON.stringify(rule)) ? { within: { ...rule! } } : { buffers: true }) }
}
/** Where a map of hexagons is of: a polygon chosen by itself, or what is around anything else that is. */
function mapFrom(project: Project, selected: readonly string[]): MapOf {
  const areaId = areaFrom(project, selected)
  const around = some(selected.filter((key) => isPlace(project, key) && key !== project.study.areaId))
  return areaId ? { areaId } : around ? withBuffers(project, around) : project.study.areaId ? { areaId: project.study.areaId } : {}
}
/** The same as a question, whichever network it is about. Null without any place. */
function fieldOf(project: Project, { areaId, around, within, buffers, separate }: MapOf): FieldAsked | null {
  const area = areaId ? project.features[areaId] : undefined
  if (!around && area?.type === 'polygon') return { area: area.parts, around: null, feeds: null }
  const chosen = around?.filter((id) => isPlace(project, id))
  const ids = chosen?.filter((id) => !feedKey(id)) ?? listed(project, (_, id) => id in project.transitRoutes || (id in project.features && isOnItsOwn(project, id)))
  const stops = chosen ? stopsIn(project, chosen) : []
  const { feeds } = chosenRoutes(project, chosen ? chosen.filter((id) => feedKey(id)?.kind === 'route') : 'all', 'either')
  const rule = within ?? USUAL_WITHIN
  const ruleFor = buffers ? usualRule(project) : () => rule
  const inFeeds = feeds.length || stops.length ? { feeds, stops, near: nearsOf(project, ruleFor) } : null
  return ids.length || inFeeds ? { area: null, around: ids.length ? aroundOf(project, ids, ruleFor, true) : null, feeds: inFeeds, ...((buffers || rule.along === 'streets') && { fieldWays: walkedWays(project) }),
    ...(separate && chosen && { geography: { kind: 'places', places: chosen.map((key): PlaceAsked => (feedKey(key) ? { key } : { key, name: placeName(project, key), around: aroundOf(project, [key], ruleFor, true) })), ways: walkedWays(project) } }) } : null
}
function placeName({ features, transitRoutes }: Project, id: Id): string {
  const route = transitRoutes[id]
  return route ? [route.number, route.name].filter(Boolean).join(' ') : features[id]?.name ?? ''
}
/** An empty polygon or origin picker must wait for a choice instead of reverting to the grid. */
function mappedField(project: Project, boundary: FieldAsked | null, selected?: Geography, allocation?: 'land' | 'whole'): FieldAsked | null {
  if (!boundary || !selected || boundary.geography) return boundary && { ...boundary, ...(allocation === 'land' && boundary.geography && { allocation }) }
  const geography = geographyOf(project, selected)
  if (!geography) return null
  return { ...boundary, geography, ...(allocation && { allocation }) }
}
const demand: Analysis<'demand'> = {
  name: 'Market Analysis',
  start(project, selected) {
    const inputs = mapFrom(project, selected)
    return fieldOf(project, inputs) && { inputs, shade: 'supported' }
  },
  ask(project, { inputs: { areaId, around, within, buffers, separate, without, future, geography, allocation } }) {
    const census = censusFor(project, future)
    const field = mappedField(project, fieldOf(project, { areaId, around, within, buffers, separate }), geography, allocation === 'land' && (without || census.future) ? undefined : allocation)
    if (!field) return null
    const everywhere = { ...field, limits: limitsOf(project.study), without: null, ways: { closed: [], links: [] }, census }
    return (without && perNetwork(project, without, (chosen): DemandQuestion => {
      const { transit, ways } = oftenAsked(project, chosen, without, usualRule(project))
      return { ...everywhere, without: { transit, within: without.under ? 'enough' : without.frequentMin ?? null }, ways }
    })) ?? everywhere
  },
}

/** In place of stops, for what is drawn without any. */
const EVERY_MI = 0.25
const placed = (path: readonly LngLat[]): { miles: number; stops: { at: LngLat; mi: number }[] } => {
  const miles = lengthMi(path)
  const count = Math.max(1, Math.round(miles / EVERY_MI))
  return { miles, stops: miles > 0 ? Array.from({ length: count + 1 }, (_, i) => ({ at: pointAlong(path, (i / count) * miles * FT_PER_MI), mi: (i / count) * miles })) : [] }
}
/** Patterns with their stops, or with places along them when none of them has any. */
function drawnPlaces(id: Id, patterns: readonly (DrawnPattern & { path: readonly LngLat[] })[]): { id: Id; patterns: DrawnPattern[]; stops: { id: string; name: string; at: LngLat }[] } {
  const stops: { id: string; name: string; at: LngLat }[] = []
  return {
    id, stops,
    patterns: patterns.map(({ path, ...pattern }) => {
      const { miles, stops: own } = placed(path)
      const named = own.map(({ at, mi }, i) => ({ id: `${pattern.id}~${i}`, at, mi }))
      stops.push(...named.map(({ id: stop, at }) => ({ id: stop, name: '', at })))
      return { ...pattern, miles, stops: named.map(({ id: stop, mi }) => ({ id: stop, mi })) }
    }),
  }
}
const isLine = (feature: Feature | undefined) => feature?.type === 'line' || feature?.type === 'route'
/** Its path with the most trips one way, and all that runs along it. */
function alongRoute(project: Project, route: TransitRoute, day: DayType): Along | null {
  const dayCounts = project.study.cost.days
  const all = route.directions.flatMap(({ id: way, patterns }) => patterns.map((pattern) => {
    const { path, stops, runMinutes, miles } = patternOut(project, route, way, pattern, [])
    const schedule = scheduleOf(route, pattern)
    return { way, path, stops, runMinutes, miles, starts: startsOf(bandsOn(schedule, day)), trips: DAY_TYPES.reduce((sum, on) => sum + tripsOn(bandsOn(schedule, on)) * dayCounts[on], 0) }
  }))
  const main = all.filter(({ way }) => way === all[0]!.way).reduce<(typeof all)[number] | null>((best, one) => (best && best.trips >= one.trips ? best : one), null)
  if (!main || main.path.length < 2) return null
  const at = (id: Id): LngLat[] => { const point = project.features[id]; return point?.type === 'point' ? [point.at] : [] }
  const placed = (stops: typeof main.stops, path: readonly LngLat[]) => (stops.length > 1 ? placesOn(main.path, stops.flatMap(({ id }) => at(id))) : placesOn(main.path, [path[0]!, path.at(-1)!]))
  return {
    path: [...main.path], stops: main.stops.map(({ id, mi }) => ({ name: project.features[id]?.name ?? '', feet: mi * FT_PER_MI })),
    served: [...new Set(all.flatMap(({ stops }) => stops.map(({ id }) => id)))].flatMap((id) => { const [feet] = placesOn(main.path, at(id)); return feet == null ? [] : [{ key: id, feet }] }),
    runs: all.map(({ way, path, stops, runMinutes, miles, starts, trips }) => ({ way: String(way), starts, trips, places: placed(stops, path), after: stops.length > 1 ? stops.map(({ mi }) => (miles > 0 ? (mi / miles) * runMinutes : 0)) : [0, runMinutes] })),
  }
}
function connectingRoute(project: Project, route: TransitRoute, day: DayType, hours: Hours | null, ruleFor: RuleFor): DrawnConnecting {
  const patterns = patternsOf(route)
  const bands = patterns.flatMap((pattern) => bandsOn(scheduleOf(route, pattern), day).filter((band) => tripsOn([band])))
  const starts = bands.flatMap((band) => { const trips = tripsOn([band]); return [band.from, band.from + (trips - 1) * band.everyMin] })
  return {
    key: route.id,
    around: aroundRoute(project, route, stopIdsOf(project, patterns), patterns, ruleFor),
    part: hasStops(route) ? drawnParts(project, [route], day)[0]! : drawnPlaces(route.id, route.directions.flatMap(({ id, patterns: own }) => own.map((pattern) => patternOut(project, route, id, pattern, [day])))),
    runs: { every: everyOfRoute(linesOf(project, route, day), { parts: partsOf(project.study), hours }), trips: tripsOn(bands), from: starts.length ? Math.min(...starts) : null, to: starts.length ? Math.max(...starts) : null, mph: speedOf(project, route) },
    paths: drawingsOf(route).flatMap((id) => { const feature = project.features[id]; return feature?.type === 'line' || feature?.type === 'route' ? [feature.path] : [] }),
  }
}
/** A line that is no transit route: there and back along it. */
function connectingLine(project: Project, id: Id, ruleFor: RuleFor): DrawnConnecting[] {
  const line = project.features[id]
  if (line?.type !== 'line' && line?.type !== 'route') return []
  const none = { weekday: [], saturday: [], sunday: [] }
  return [{
    key: id, around: aroundOf(project, [id], () => ruleFor('bus')), paths: [line.path], runs: { every: null, trips: 0, from: null, to: null, mph: null },
    part: drawnPlaces(id, [line.path, line.path.toReversed()].map((path, i) => ({ id: `${id}${i}`, directionId: String(i), path, bands: none, runMinutes: 0, miles: 0, stops: [] }))),
  }]
}
/** The shortest segment, at first. */
export const USUAL_LEAST_MI = 1
/** All of a network, for where the routes that were asked about stand in it. */
function rankedIn(project: Project, asked: readonly TransitRoute[], { drawn, feeds }: Chosen, day: DayType, ruleFor: RuleFor): RouteReachQuestion['network'] {
  const others = drawn.filter(({ id }) => !asked.some((one) => one.id === id)).flatMap((route) => {
    const [along, patterns] = [alongRoute(project, route, day), patternsOf(route)]
    // What runs there changes nothing about who is near it.
    return along ? [{ key: route.id, around: aroundRoute(project, route, stopIdsOf(project, patterns), patterns, ruleFor), along: { ...along, runs: [], served: [] } }] : []
  })
  const near = nearsOf(project, ruleFor)
  return { keys: drawn.map(({ id }) => id), drawn: others, feeds: feeds.length ? { feeds, near } : null, ways: waysFor(project, others.map(({ around }) => around), feeds.length ? near : undefined) }
}
const routeReach: Analysis<'routeReach'> = {
  name: 'Market Analysis',
  start(project, selected) {
    const isAlone = (id: Id) => isLine(project.features[id]) && isOnItsOwn(project, id)
    const [routes, lines] = [selected.filter((key) => isRoute(project, key)), selected.filter(isAlone)]
    const asked = { minutes: 45, ...(hasRoutes(project) && { time: middayOf(project.study) }), segments: { leastMi: USUAL_LEAST_MI } }
    if (lines.length) return { inputs: { routes, lines, ...asked } }
    if (hasRoutes(project)) return { inputs: { ...ofOne(routesFrom(project, selected)), ...asked } }
    const all = listed(project, (_, id) => isAlone(id))
    return all.length ? { inputs: { routes: [], lines: all, ...asked } } : null
  },
  ask(project, { inputs: { routes, network, lines = [], minutes, day = project.study.day, time, future, segments } }) {
    const { drawn, feeds } = chosenRoutes(project, routes, networkMeant(project, network))
    const ruleFor = usualRule(project)
    const hours = hoursOf(project.study, time)
    const own = [...drawn.map((route) => connectingRoute(project, route, day, hours, ruleFor)), ...lines.flatMap((id) => connectingLine(project, id, ruleFor))].map((one) => {
      const route = project.transitRoutes[one.key]
      const along = route ? alongRoute(project, route, day) : { path: one.paths[0]!, stops: [], runs: [], served: [] }
      return along ? { ...one, along } : one
    })
    if (!own.length && !feeds.length) return null
    const near = nearsOf(project, ruleFor)
    return {
      drawn: own, feeds: feeds.length ? { feeds, near } : null, day, hours, within: minutes, parts: partsOf(project.study), mph: project.study.walking.speedMph, limits: limitsOf(project.study),
      ways: waysFor(project, own.map(({ around }) => around), feeds.length ? near : undefined), census: censusFor(project, future),
      leastMi: segments?.leastMi ?? USUAL_LEAST_MI, cost: costAsked(project, { drawn, feeds }, 1),
      network: rankedIn(project, drawn, chosenRoutes(project, 'all', networkMeant(project, network)), day, ruleFor),
    }
  },
}

const times: Analysis<'times'> = {
  name: 'Travel Times',
  start(project, selected) {
    if (!hasRoutes(project)) return null
    const ids = selected.filter((key) => isPoint(project, key))
    // Points are where people go. Anything else is where they are.
    return { inputs: { measure: ids.length > 1 ? 'between' : ids.length ? 'to' : 'jobs', ids, ...mapFrom(project, ids.length ? [] : selected), minutes: 45, transit: { routes: 'all', from: 420, to: 480 } } }
  },
  ask(project, { inputs: { measure, ids, ends, areaId, around, minutes, transit, future, geography, allocation } }) {
    const { walking: { speedMph }, day } = project.study
    const placesIn = (some: readonly string[]) => some.flatMap((id) => {
      const one = project.features[id]
      return one?.type === 'polygon' ? (measure === 'between' ? [{ id, at: null, parts: one.parts }] : []) : isPoint(project, id) ? [{ id, at: one?.type === 'point' ? one.at : null }] : []
    })
    const places = measure === 'jobs' ? [] : placesIn(ids)
    // Trips are between different places.
    const ended = measure === 'between' && ends ? placesIn(ends) : null
    if (ended && !places.some((from) => ended.some((to) => to.id !== from.id))) return null
    const field = measure === 'between' ? null : mappedField(project, fieldOf(project, { areaId, around }), geography, allocation)
    if (places.length < { between: ended ? 1 : 2, from: 1, to: 1, jobs: 0 }[measure] || (measure !== 'between' && !field)) return null
    const { day: on = day, from, to } = transit
    return perNetwork(project, transit, ({ drawn, feeds }) => ({
      measure, places, ...(ended && { ends: ended }), stops: measure === 'jobs' ? [] : stopsIn(project, [...new Set([...ids, ...ended ? ends! : []])]), field, minutes: measure === 'jobs' ? minutes : 0,
      transit: { drawn: drawnParts(project, drawn, on), feeds, day: on, from, to, mph: speedMph, riding: ridingOf(project.study) }, census: censusFor(project, measure === 'between' ? null : future),
    }))
  },
}

const frequency: Analysis<'frequency'> = {
  name: 'Service Levels',
  start(project, selected) {
    const lines = some(selected.filter((id) => isPath(project.features[id])))
    const areaId = lines ? undefined : areaFrom(project, selected) ?? project.study.areaId
    return hasRoutes(project) ? { inputs: { ...routesFrom(project, selected), ...(lines && { lines }), ...(areaId && { areaId, names: true }), time: middayOf(project.study) } } : null
  },
  ask(project, { inputs: { day = project.study.day, time, metric, target, areaId, lines: ids, names, ...inputs } }) {
    const lines = (ids ?? []).flatMap((id) => { const line = project.features[id]; return isPath(line) ? [{ id, path: line.path }] : [] })
    // Corridors are nothing until one is chosen.
    if (ids && !lines.length) return null
    const area = areaId && !ids ? project.features[areaId] : undefined
    return perNetwork(project, inputs, (chosen): FrequencyQuestion => ({
      ...runsAsked(project, chosen, day, metric), parts: partsOf(project.study), hours: hoursOf(project.study, time), ...(metric === 'standard' && target && { target }),
      cost: costAsked(project, chosen, 0), area: area?.type === 'polygon' ? area.parts : null, ...(lines.length > 0 && { lines }), ...((names || lines.length > 0) && { names: true }),
    }))
  },
}

/** What the chosen transit routes take to run. `each` is what every hour costs, whatever the settings. */
export function costAsked(project: Project, { drawn, feeds }: Chosen, each?: number): CostQuestion {
  const { perHour, hours, layover, deadheadPercent, days } = project.study.cost
  return {
    drawn: drawn.map((route) => ({ id: route.id, runs: costRouteOf(project, route), perHour: each ?? route.costPerHour ?? perHour, lines: linesOf(project, route, 'weekday') })), feeds,
    midday: hoursOf(project.study, middayOf(project.study))!, settings: { perHour: each ?? perHour, hours, layover, deadheadPercent, days },
    ...linkedCosts(project, feeds.map(({ layerId }) => layerId)),
  }
}
const cost: Analysis<'cost'> = {
  name: 'Operating Cost',
  start: (project, selected) => (hasRoutes(project) ? { inputs: routesFrom(project, selected) } : null),
  ask(project, { inputs }) {
    return perNetwork(project, inputs, (chosen) => costAsked(project, chosen))
  },
}

/** What says how many ride a drawn transit route, besides its trips. */
function drawnRidden(project: Project, route: TransitRoute, ruleFor: RuleFor): DrawnRidden {
  const patterns = patternsOf(route)
  const [main] = patterns
  const mph = speedOf(project, route)
  const runMinutes = runMinutesOf(project, route, main!)
  return {
    ...(runMinutes > 0 && { runMinutes }),
    id: route.id, around: aroundRoute(project, route, stopIdsOf(project, patterns), patterns, ruleFor), pace: mph > 0 ? Number((60 / mph).toFixed(3)) : null,
    ...(route.directions.length === 1 && isClosed(tripPath(project, main!)) && { isLoop: true as const }), ...(kindOfMode(route.mode) === 'rail' && { isRail: true as const }),
  }
}
const ridership: Analysis<'ridership'> = {
  name: 'Ridership Forecast',
  start: (project, selected) => (hasRoutes(project) ? { inputs: { routes: routesFrom(project, selected).routes } } : null),
  ask(project, { inputs: { routes, future } }) {
    // Only which ones have a count, so that changing one asks nothing again.
    const counted = countedIn(project)
    const [existing, proposed] = [chosenRoutes(project, 'all', 'existing'), chosenIn(project, routes, 'proposed')]
    const isCounted = new Set(counted)
    const drawn = [...new Set([...existing.drawn, ...proposed.drawn, ...Object.values(project.transitRoutes).filter(({ id }) => isCounted.has(id))])]
    if (!drawn.length && !existing.feeds.length && !proposed.feeds.length) return null
    const ruleFor = usualRule(project)
    const [near, own] = [nearsOf(project, ruleFor), drawn.map((route) => drawnRidden(project, route, ruleFor))]
    const { feeds: _, ...asked } = costAsked(project, { drawn, feeds: [] })
    const cost = { ...asked, ...linkedCosts(project, [...existing.feeds, ...proposed.feeds].map(({ layerId }) => layerId)) }
    const [census, ahead] = [censusFor(project, null), censusFor(project, future)]
    const idsOf = ({ drawn: some, feeds }: Chosen) => ({ drawn: some.map(({ id }) => id), feeds })
    return {
      drawn: own, existing: idsOf(existing), proposed: idsOf(proposed), counted, cost, near,
      ways: waysFor(project, own.map(({ around }) => around), existing.feeds.length || proposed.feeds.length ? near : undefined), census, ahead: ahead.future ? ahead : null,
    }
  },
}

const stops: Analysis<'stops'> = {
  name: 'Stop Analysis',
  start(project, selected) {
    const chosen = some(selected.filter((key) => isStop(project, key)))
    return hasRoutes(project) ? { inputs: { ...(chosen ? { routes: 'all' } : ofOne(routesFrom(project, selected))), ...(chosen && { stops: chosen }), closeFt: 600 } } : null
  },
  ask(project, { inputs }) {
    const { routes, network, stops: only, day = project.study.day, closeFt } = inputs
    const [chosen, all] = [routes, 'all' as const].map((some) => chosenRoutes(project, some, networkMeant(project, network))) as [Chosen, Chosen]
    if ((!chosen.drawn.length && !chosen.feeds.length) || only?.length === 0) return null
    const { study } = project
    const shared = { day, parts: partsOf(study), only: only ? [...only].sort() : null, mph: study.walking.speedMph, transferMin: ridingOf(study).transferMin, transferMi: assumed(study, 'walkBetweenStops') }
    // Riders change to any transit route, also to one that the result is not about.
    const drawn = [...all.drawn, ...chosen.drawn.filter((route) => !all.drawn.includes(route))]
    const feeds = withParts(all.feeds, chosen.feeds)
    const about = routes === 'all' ? null : [...routes].sort()
    if (inputs.show !== 'transfers') return { ...shared, drawn: linesAndStops(project, drawn, day), feeds, closeFt, ...(about && { about }) }
    return {
      ...shared, drawn: { lines: [], stops: [] }, feeds, closeFt: 0,
      transfers: { placeFt: placeFtOf(inputs), about, drawn: drawnParts(project, drawn, day).map((part, i) => ({ ...part, paths: drawn[i]!.directions.flatMap(({ patterns: [main] }) => { const path = main && tripPath(project, main); return path && path.length > 1 ? [[...path]] : [] }) })) },
    }
  },
}
/** What some drawn transit routes run on a day, with where their stops are. */
function linesAndStops(project: Project, drawn: readonly TransitRoute[], day: DayType): StopsQuestion['drawn'] {
  const lines = drawn.flatMap((route) => linesOf(project, route, day))
  return { lines, stops: [...new Set(lines.flatMap((line) => line.stops))].flatMap((id) => { const point = project.features[id]; return point?.type === 'point' ? [{ id, at: point.at }] : [] }) }
}
/** Some transit routes of feeds, and others. */
const withParts = (all: readonly FeedPart[], others: readonly FeedPart[]): FeedPart[] => {
  const missing = others.flatMap((part): FeedPart[] => {
    const own = all.find(({ layerId }) => layerId === part.layerId)
    const left = part.only?.filter((id) => !own || (own.only ? !own.only.includes(id) : own.without.includes(id))) ?? []
    return left.length ? [{ ...part, only: left }] : []
  })
  return [...all, ...missing]
}
/** What there is around one stop, with every transit route that is planned. */
export function stopQuestion(project: Project, key: StopKey, day: DayType): StopQuestion {
  const { drawn, feeds } = chosenRoutes(project, 'all', networkMeant<NetworkName>(project, undefined))
  const serving = drawn.filter((route) => patternsOf(route).some(({ stopIds }) => stopIds.includes(key)))
  return {
    key, feeds, day, parts: partsOf(project.study), transferMi: assumed(project.study, 'walkBetweenStops'),
    drawn: { ...linesAndStops(project, drawn, day), paths: serving.flatMap((route) => route.directions.flatMap(({ id, patterns }) => { const main = patterns.find(({ stopIds }) => stopIds.includes(key)); return main ? [{ route: route.id, way: String(id), path: [...tripPath(project, main)] }] : [] })) },
  }
}

export const ANALYSES: { [K in AnalysisKind]: Analysis<K> } = { adaArea, paratransit, microtransit, commingling, flows, areaProfile, coverage, reach, equity, demand, routeReach, times, frequency, cost, ridership, stops }
/** Whether two kinds of result are views of one analysis. */
export const isSameAnalysis = (a: AnalysisKind, b: AnalysisKind): boolean => ANALYSES[a].name === ANALYSES[b].name
/** Settings that a result goes by without asking again, since the page works that part out from the answer. */
export const ON_THE_PAGE: Partial<Record<AnalysisKind, readonly SettingsId[]>> = { equity: ['equity', 'major'], ridership: ['elasticity'], adaArea: ['paratransit', 'paratransitDemand'], paratransit: ['paratransit', 'paratransitDemand'], microtransit: ['cost', 'zoneVehicles'], commingling: ['cost', 'paratransit', 'zoneVehicles', 'commingling'] }
/** Whether residents and jobs are part of its answer. Commutes have no forecast. */
export const hasPeople = ({ kind, inputs }: Pick<Result, 'kind' | 'inputs'>): boolean => kind !== 'cost' && kind !== 'flows' && kind !== 'stops' && kind !== 'frequency' && !(kind === 'times' && (inputs as { measure: TimesMeasure }).measure === 'between')
/** By what they answer. */
export const HEADINGS: { heading: string; kinds: AnalysisKind[] }[] = [
  { heading: 'Population and Equity', kinds: ['areaProfile', 'equity'] },
  { heading: 'Access', kinds: ['coverage', 'reach'] },
  { heading: 'Market and Ridership', kinds: ['demand', 'flows', 'ridership'] },
  { heading: 'Operations', kinds: ['cost', 'stops'] },
  { heading: 'Demand Response', kinds: ['adaArea', 'microtransit'] },
]
/** The kind that stands for its analysis in menus and in the guide. */
export const listedAs = (kind: AnalysisKind): AnalysisKind => HEADINGS.flatMap(({ kinds }) => kinds).find((one) => isSameAnalysis(one, kind)) ?? kind
/** The question of any result. */
export const questionOf = <K extends AnalysisKind>(project: Project, result: ResultOf<K>): Questions[K] | Both<Questions[K]> | null => (ANALYSES[result.kind as K] as Analysis<K>).ask(project, result)
