// What a map file holds: the shapes of some features, transit routes and layers, with what is known about each.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas } from '../engines/clip.ts'
import { shapesFromGeoJson } from '../engines/files/geojson.ts'
import { segmentsShown } from './reached.ts'
import type { FieldValue, FileShape, Geometry } from '../engines/files/shapes.ts'
import { demandOf, RATINGS } from '../engines/demand.ts'
import { attributesOfZone, partsOfZone } from './geography.ts'
import { tripsShown } from './journeys.ts'
import { gainedIn, isConnections, linesOf, lostIn, mappedFlows, pairName, tripKinds, sideOf } from './flows.ts'
import { mappedMicrotransit, serviceFor, sharingOf } from './microtransit.ts'
import { differenceOf } from '../engines/overTime.ts'
import { figureShown, isWorked, mappedAs, partsOfHexagon, periodsOf, periodsShown, valueIn } from './overTime.ts'
import { mappedParatransit, whoLabel } from './paratransit.ts'
import { HEXAGON_ACRES } from '../engines/hexagons.ts'
import { lengthMi } from '../engines/paths.ts'
import { roundJobs } from '../engines/flows.ts'
import type { PairShown } from './flows.ts'
import type { Counts } from '../engines/people.ts'
import { FIGURES, PROFILE_COUNTS } from '../engines/profile.ts'
import { bandsOn, tripsOn } from '../engines/schedule.ts'
import { nameIn } from './addShapes.ts'
import { asAnswered } from './asAnswered.ts'
import { CHANGED, demandPairs, equityPairs, isCompared, nearLabels, NOBODY, timesPairs } from './changes.ts'
import { levelsOf } from './serviceLevels.ts'
import { typeOf, usedBy } from './items.ts'
import { featureLook, layerLook, routeLook } from './looks.ts'
import { MODE_NAMES } from './modes.ts'
import { ridersOf } from './riders.ts'
import type { FeedLayer, ShapesLayer } from './routes.ts'
import { costOf, directionName, milesOf, runMinutesOf, scheduleOf, tripPath } from './transit.ts'
import { NO_TRANSFER } from './transfers.ts'
import type { AreaProfileResult, Connections, Feature, Id, LngLat, Mode, OverTime, Parts, PeopleFigures, Project, Result, RouteKey, StopKey, Times, TransfersFound, TransitRoute } from './types.ts'

const round = (value: number, digits: number) => Number(value.toFixed(digits))
/** As the other columns of a file are written. */
const column = (id: string) => id.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
const known = (fields: Record<string, FieldValue | undefined>): Record<string, FieldValue> =>
  Object.fromEntries(Object.entries(fields).filter((entry): entry is [string, FieldValue] => entry[1] !== undefined && entry[1] !== ''))

function geometryOf(feature: Feature): Geometry {
  switch (feature.type) {
    case 'point': case 'text': return { type: 'point', at: feature.at }
    case 'line': case 'route': return { type: 'line', path: feature.path }
    case 'polygon': return { type: 'polygon', parts: feature.parts }
  }
}

function fromFeature(project: Project, feature: Feature): FileShape {
  const isPoint = feature.type === 'point'
  const numbers = (usedBy(project).get(feature.id) ?? []).map((id) => project.transitRoutes[id]!.number).filter(Boolean)
  return {
    geometry: geometryOf(feature),
    name: feature.name,
    color: featureLook(feature).color,
    fields: known({
      type: typeOf(feature),
      text: feature.type === 'text' ? feature.text : undefined,
      stop_code: isPoint ? feature.stopCode : undefined,
      routes: numbers.join(', '),
      group: feature.groupId && project.groups[feature.groupId]?.name,
      miles: 'path' in feature ? round(lengthMi(feature.path), 3) : undefined,
      sq_miles: feature.type === 'polygon' ? round(areaSqMi(feature.parts), 4) : undefined,
      notes: feature.notes,
    }),
  }
}

/** One line for each direction and pattern, in the direction it runs. */
function fromRoute(project: Project, route: TransitRoute): FileShape[] {
  const { vehicles } = costOf(project, route)
  return route.directions.flatMap((direction) => direction.patterns.map((pattern): FileShape => ({
    geometry: { type: 'line', path: [...tripPath(project, pattern)] },
    name: route.name,
    color: routeLook(route).color,
    fields: known({
      type: 'Transit route',
      number: route.number,
      mode: MODE_NAMES[route.mode],
      direction: directionName(project, direction),
      pattern: direction.patterns.length > 1 ? pattern.name ?? project.features[pattern.path.featureId]!.name : undefined,
      miles: round(milesOf(project, pattern), 3),
      minutes: round(runMinutesOf(project, route, pattern), 1),
      trips: tripsOn(bandsOn(scheduleOf(route, pattern), 'weekday')),
      vehicles,
      group: route.groupId && project.groups[route.groupId]?.name,
      notes: route.notes,
    }),
  })))
}

type Shape = (parts: Parts, fields: Record<string, FieldValue | undefined>) => FileShape[]
/** What changed between two networks. */
function fromChange(result: Result, shape: Shape, figures: (counts: Counts) => Record<string, number | undefined>, { route, stop }: Names, name: string): FileShape[] {
  switch (result.kind) {
    case 'adaArea': return result.output!.changed!.flatMap(({ parts, sqMi, ...counts }, at) => shape(parts, { change: CHANGED.adaArea[at], sq_miles: round(sqMi, 4), ...figures(counts) }))
    case 'coverage': return result.output!.parts.flatMap((parts, at) => shape(parts, { ...(result.output!.metric && { measure: levelsOf(result).measure }), change: levelsOf(result).nearChanges[at], ...figures(result.output!.changed![at]!) }))
    case 'reach': return result.output!.changed!.flatMap(({ parts, ...counts }, at) => shape(parts, { change: CHANGED.reach[at], ...figures(counts) }))
    case 'frequency': {
      const { changes, change, text, heading } = levelsOf(result)
      return result.output!.streets.flatMap((street) => street.paths.map((path): FileShape => ({
      geometry: { type: 'line', path }, name: street.routes.map(route).filter(Boolean).join(', ') || name,
      fields: known({ type: 'Result', ...(street.names?.length && { street: street.names.join(', ') }), change: changes[change(street)], every_before: street.before ?? undefined, every_after: street.every ?? undefined, miles: round(lengthMi(path), 3),
        ...(result.output?.metric && result.output.metric !== 'frequency' && { measure: heading, level_before: text(street, true) ?? undefined, level_after: text(street) ?? undefined }) }),
      })))
    }
    case 'demand': return demandPairs(result.output!).flatMap(({ id, before, after, at }) => shape(partsOfZone(result.output!, id), { ...attributesOfZone(result.output!, id),
      change: nearLabels(!!result.inputs.without?.under)[at], ...Object.fromEntries((Object.keys(NOBODY) as (keyof PeopleFigures)[]).flatMap((figure) => [[`${column(figure)}_before`, before[figure]], [`${column(figure)}_after`, after[figure]]])),
    }))
    case 'times': {
      const { measure } = result.inputs
      if (measure === 'between') return tripsOut(result.output!, stop)
      const what = measure === 'jobs' ? 'jobs' : 'minutes'
      return timesPairs(result.output!, measure).flatMap(({ id, before, after, at, residents }) => shape(partsOfZone(result.output!, id), { ...attributesOfZone(result.output!, id), change: CHANGED[what][at], [`${what}_before`]: before ?? undefined, [`${what}_after`]: after ?? undefined, residents }))
    }
    case 'equity': return equityPairs(result.output!).flatMap(({ id, before, after, at, residents, minority, lowIncome }) => shape(partsOfZone(result.output!, id), { ...attributesOfZone(result.output!, id), change: CHANGED.jobs[at], trips_before: before, trips_after: after, residents, minority, low_income: lowIncome }))
    case 'flows': return linesOut(result, ({ before, changed }) => ({ with_trip_before: roundJobs(before!.connected) ?? undefined, gained: roundJobs(gainedIn(changed)) ?? undefined, lost: roundJobs(lostIn(changed)) ?? undefined }))
    default: return []
  }
}

/** The lines between places. */
function linesOut(result: Extract<Result, { kind: 'flows' }>, more: (pair: PairShown) => Record<string, FieldValue | undefined>): FileShape[] {
  const lines = linesOf(result)
  if (!lines) return []
  const { output } = result
  const between = isConnections(output) ? output : output!.links
  // The area has no name of its own in an answer without transit.
  const nameOf = ({ name }: PairShown['from']) => name || 'Area'
  return lines.pairs.flatMap((pair): FileShape[] => (pair.path ? [{
    geometry: { type: 'line', path: pair.path }, name: pairName({ from: { ...pair.from, name: nameOf(pair.from) }, to: { ...pair.to, name: nameOf(pair.to) } }),
    fields: known({
      type: 'Result', home: nameOf(pair.from), work: nameOf(pair.to), jobs: roundJobs(pair.all) ?? undefined,
      ...(!lines.isPlain && { minutes: between!.minutes, with_trip: roundJobs(pair.connected) ?? undefined, without_trip: roundJobs(pair.gap) ?? undefined, ...more(pair) }),
    }),
  }] : []))
}
/** The arrows between places. */
function tripsOut(output: Times, nameOf: Names['stop']): FileShape[] {
  const minutes = (value: number | null | undefined) => (value == null ? undefined : round(value, 1))
  return tripsShown(output).flatMap(({ pair, before, path }): FileShape[] => {
    const [from, to, { spread }] = [nameOf(pair.from), nameOf(pair.to), pair]
    return path ? [{
      geometry: { type: 'line', path }, name: `${from} to ${to}`,
      fields: known({
        type: 'Result', from, to, minutes: minutes(pair.minutes), ...(output.before && { minutes_before: minutes(before?.minutes) }),
        ...(spread ? { shortest: minutes(spread.shortest), nine_in_ten: minutes(spread.most), longest: minutes(spread.longest), with_trip: round(100 * spread.share, 1) } : { walk: minutes(pair.walk), wait: minutes(pair.wait), ride: minutes(pair.ride), transfers: pair.transfers }),
      }),
    }] : []
  })
}
/** The jobs of a pair by the kind of trip. */
const kindsOut = (output: Connections) => { const kinds = tripKinds(output); return (pair: PairShown) => Object.fromEntries(kinds.map(({ label, at }) => [column(label).toLowerCase(), roundJobs(pair.jobs[at]!) ?? undefined])) }
type ShapeOf = (parts: Parts, fields: Record<string, FieldValue | undefined>) => FileShape[]
/** Every figure of each hexagon in every period, under the last year of it. That on the map also has its margins of error and its change. */
function hexagonsOut(result: AreaProfileResult, over: OverTime, shape: ShapeOf): FileShape[] {
  const [mapped, shown] = [figureShown(result.shade), periodsShown(result, over)]
  const [from, to] = shown ? [shown.all[shown.isChange ? shown.from : 0]!, shown.all[shown.to]!] : []
  const known = [...over.surveyed, ...over.worked].flatMap((id) => periodsOf(over, id === 'householdDensity' ? 'households' : id).map((period) => ({ id, period })))
  return over.hexagons.flatMap((hexagon) => {
    const change = from && to && from !== to ? differenceOf(valueIn(over, hexagon, mapped, from), valueIn(over, hexagon, mapped, to), isWorked(mapped)) : null
    return shape(partsOfHexagon(over, hexagon), {
      hexagon: hexagon.id,
      ...Object.fromEntries(known.flatMap(({ id, period }) => { const { value } = valueIn(over, hexagon, id, period); return value === null ? [] : [[`${column(id)}_${period.to}`, value]] })),
      ...Object.fromEntries((shown?.all ?? []).flatMap((period) => { const { margin } = valueIn(over, hexagon, mapped, period); return margin === undefined ? [] : [[`map_margin_${period.to}`, margin]] })),
      ...(change && { map_figure: column(mappedAs(mapped)), map_change: round(change.change, 2), map_from: from!.label, map_to: to!.label, ...(change.isClear !== null && { map_change_clear: change.isClear ? 'yes' : 'no' }) }),
    })
  })
}

/** What a result found, one shape for each of its areas. */
function fromResult(project: Project, inProject: Result, { route, stop }: Names): FileShape[] {
  const result = asAnswered(inProject)
  const { name, output } = result
  if (!output) return []
  const figures = ({ residents, jobs }: Counts) => ({ residents: residents.value === null ? undefined : Math.round(residents.value), jobs: jobs.value ?? undefined })
  const shape = (parts: Parts, fields: Record<string, FieldValue | undefined>): FileShape[] => (parts.length ? [{ geometry: { type: 'polygon', parts }, name, fields: known({ type: 'Result', ...fields }) }] : [])
  if (isCompared(result)) return fromChange(result, shape, figures, { route, stop }, name)
  switch (result.kind) {
    // The gaps are part of the area, and a shape of their own.
    case 'adaArea': {
      const { parts, gaps, sqMi, gapsSqMi, counts } = result.output!
      return [...shape(parts, { part: result.inputs.basis === 'all' ? 'all service hours' : 'peak extent', sq_miles: round(sqMi, 4), ...figures(counts) }), ...shape(gaps, { part: 'filled gaps', sq_miles: round(gapsSqMi, 4) })]
    }
    // The figures are of everywhere near transit at least as good, though only what a better class leaves is drawn.
    case 'coverage': return result.output!.parts.flatMap((parts, at) => shape(parts, { ...(result.output!.metric && { measure: levelsOf(result).measure }), near: levelsOf(result).upTo[at], ...figures(result.output!.near[at]!) }))
    case 'frequency': {
      const { text, heading } = levelsOf(result)
      return result.output!.streets.flatMap((street) => street.paths.map((path): FileShape => ({
        geometry: { type: 'line', path }, name: street.routes.map(route).filter(Boolean).join(', '),
        fields: known({ type: 'Result', ...(street.names?.length && { street: street.names.join(', ') }), every: street.every ?? undefined, miles: round(lengthMi(path), 3),
          ...(result.output?.metric && result.output.metric !== 'frequency' && { measure: heading, level: text(street) ?? undefined }) }),
      })))
    }
    // Each reaches as far as its own time, though only the part beyond the one before is drawn.
    case 'reach': return result.output!.times.flatMap(({ minutes, sqMi, ...counts }, i, times) => shape(joinAreas(times.slice(0, i + 1).flatMap(({ parts }) => parts)), { minutes, sq_miles: round(sqMi, 4), ...figures(counts) }))
    case 'areaProfile': if (result.output!.over) return hexagonsOut(result, result.output!.over, shape); else return result.output!.areas.flatMap(({ geoid, name, parts, values }) =>
      shape(parts, { ...(name !== undefined ? { area: name } : result.inputs.geography?.kind === 'hex' ? { acres: result.inputs.geography.acres } : { geoid }), ...Object.fromEntries([...FIGURES, ...PROFILE_COUNTS].flatMap(({ id }) => (values[id] == null ? [] : [[column(id), round(values[id], 2)]]))) }))
    case 'stops': if (result.output!.transfers) return transfersOut(result.output!.transfers, stop, route); else return result.output!.stops.map(({ key, at, routes, trips, every, next, into, transfers }): FileShape => ({
      geometry: { type: 'point', at }, name: stop(key),
      fields: known({
        type: 'Stop', routes: routes.map(route).filter(Boolean).join(', '), trips, every: every ?? undefined, feet_to_next: next ?? undefined, other_routes_nearby: transfers, combine_with: into && stop(into),
        riders: ridersOf(project, key)?.[result.inputs.day ?? project.study.day],
      }),
    }))
    case 'demand': return result.output!.hexagons.flatMap(({ id, whole, supports, ...one }) => shape(partsOfZone(result.output!, id), { ...attributesOfZone(result.output!, id), demand_per_acre: round(demandOf((whole ?? one).riders, (whole ?? one).jobs) / (whole?.acres ?? one.acres ?? HEXAGON_ACRES), 2), supported: supports === undefined ? undefined : RATINGS[supports], ...Object.fromEntries(Object.entries(one).map(([figure, value]) => [column(figure), value])) }))
    case 'times': return result.inputs.measure === 'between' ? tripsOut(result.output!, stop) : result.output!.hexagons.flatMap(({ id, value, residents }) => shape(partsOfZone(result.output!, id), { ...attributesOfZone(result.output!, id), [result.inputs.measure === 'jobs' ? 'jobs' : 'minutes']: value ?? undefined, residents }))
    case 'equity': return result.output!.hexagons.flatMap(({ id, trips, residents, minority, lowIncome }) => shape(partsOfZone(result.output!, id), { ...attributesOfZone(result.output!, id), trips, residents, minority, low_income: lowIncome }))
    case 'paratransit': return mappedParatransit(result).flatMap(({ parts, acres, count, trips, perSqMi }) => shape(parts, { acres: round(acres, 1), [whoLabel(result) === 'Difficulty walking' ? 'difficulty_walking' : whoLabel(result) === '65 and over' ? 'age_65_and_over' : whoLabel(result).toLowerCase()]: round(count, 1), trips_per_year: trips === null ? undefined : round(trips, 0), [trips === null ? 'per_sq_mile' : 'trips_per_sq_mile']: round(perSqMi, 1) }))
    // Lines as on the map, with all jobs or those that the map is about.
    case 'flows': if (isConnections(result.output)) return linesOut(result, result.output.isPlain ? () => ({}) : kindsOut(result.output)); else return [...linesOut(result, result.output!.links ? kindsOut(result.output!.links) : () => ({})), ...mappedFlows(result).flatMap(({ geoid, parts, all, low }) => shape(parts, known({
      geoid, direction: sideOf(result) === 'work' ? 'workplaces' : 'homes', jobs: roundJobs(all) ?? undefined, jobs_to_1250: roundJobs(low) ?? undefined,
    })))]
    // The zones with their figures, and where the trips are.
    case 'microtransit': return [
      ...result.output!.zones.flatMap(({ id, parts, sqMi, residents, jobs }) => {
        const cases = result.estimate?.zones.find((one) => one.id === id)?.cases ?? []
        return shape(parts, {
          part: 'zone', shared_rides: sharingOf(serviceFor(project, id, result.inputs)), operating_day: cases[0]?.daily?.day, zone: project.features[id]?.name, sq_miles: round(sqMi, 4), ...figures({ residents, jobs }),
          ...Object.fromEntries(cases.flatMap((one, i) => { const end = ['low', 'typical', 'high'][i]!; return [[`weekday_requests_${end}`, one.weekdayTrips === null ? undefined : round(one.weekdayTrips, 0)], [`requests_${end}`, one.daily?.requests], [`served_${end}`, one.daily?.served ?? undefined], [`unserved_${end}`, one.daily?.served == null ? undefined : one.daily.requests - one.daily.served], [`wait_min_${end}`, one.daily?.wait ?? undefined], [`vehicles_${end}`, (one.daily ? one.daily.vehicles : one.vehicles) ?? undefined], [`hours_${end}`, one.revenueHours === null ? undefined : round(one.revenueHours, 0)], [`cost_${end}`, one.cost === null ? undefined : round(one.cost, 0)]] })),
        })
      }),
      ...mappedMicrotransit(result).flatMap(({ parts, acres, trips, perSqMi }) => shape(parts, { part: 'hexagon', acres: round(acres, 1), requests: round(trips, 1), requests_per_sq_mile: round(perSqMi, 1) })),
    ]
    case 'routeReach': return segmentsShown(result)?.map(({ route: key, path, start, end, from, to, residents, jobs, supports, density, ranks, every, hours }): FileShape => ({
      geometry: { type: 'line', path }, name: route(key),
      fields: known({ type: 'Result', from: start || undefined, to: end || undefined, miles: round(to - from, 2), residents, jobs, supported: supports === null ? undefined : RATINGS[supports], per_acre: density ?? undefined, percentile: ranks?.density, every: every ?? undefined, revenue_hours_per_year: hours ?? undefined }),
    })) ?? result.output!.routes.flatMap(({ key, paths, reached, supports, density, ranks, every, trips, both, direct, residents, jobs }) => paths.map((path): FileShape => ({
      geometry: { type: 'line', path }, name: route(key),
      fields: known({ type: 'Result', residents: reached?.residents, jobs: reached?.jobs, minutes: result.inputs.minutes, every: every ?? undefined, trips, both_ways: both ?? undefined, directness: direct ?? undefined, residents_near: residents, jobs_near: jobs, supported: RATINGS[supports], per_acre: density, percentile: ranks?.density }),
    })))
    // Nowhere in particular.
    case 'cost': case 'ridership': case 'commingling': return []
  }
}
function transfersOut({ places, crossings }: TransfersFound, stop: (key: StopKey) => string, route: (key: RouteKey) => string | undefined): FileShape[] {
  const names = (routes: readonly RouteKey[]) => [...new Set(routes)].map(route).filter(Boolean).join(', ')
  return [
    ...places.map(({ key, at, stops, routes, trips, wait }): FileShape => ({ geometry: { type: 'point', at }, name: stop(key), fields: known({ type: 'Transfer place', routes: names(routes), stops: stops.length, trips, median_wait: wait ?? undefined }) })),
    ...crossings.map(({ at, pairs, trips }): FileShape => ({ geometry: { type: 'point', at }, name: NO_TRANSFER, fields: known({ type: NO_TRANSFER, routes: names(pairs.flatMap(([a, b]) => [a, b])), trips, feet_to_transfer: pairs[0]?.[2] ?? undefined }) })),
  ]
}
/** What transit routes and stops are called, by key: numbers for transit routes. */
export interface Names { route: (key: RouteKey) => string; stop: (key: StopKey) => string }
const drawnNames = ({ transitRoutes, features }: Project): Names => ({ route: (key) => transitRoutes[key]?.number ?? features[key]?.name ?? '', stop: (key) => features[key]?.name ?? '' })

/** Features, transit routes and results, in the order given. A transit route brings its stops, and stands for the drawings under it. */
export function shapesOut(project: Project, ids: readonly Id[], names = drawnNames(project)): FileShape[] {
  const routes = ids.flatMap((id) => project.transitRoutes[id] ?? [])
  const stops = routes.flatMap(({ directions }) => directions.flatMap(({ patterns }) => patterns.flatMap(({ stopIds }) => stopIds)))
  const used = usedBy(project)
  // A drawing chosen by itself is wanted, though a transit route follows it.
  const alone = !routes.length
  const features = [...new Set([...ids, ...stops])].flatMap((id) => {
    const feature = project.features[id]
    return feature && (alone || feature.type === 'point' || !used.has(id)) ? [feature] : []
  })
  return [...ids.flatMap((id) => (project.results[id] ? fromResult(project, project.results[id], names) : [])), ...routes.flatMap((route) => fromRoute(project, route)), ...features.map((feature) => fromFeature(project, feature))]
}

/** Whether any of these is somewhere on the map. */
export const hasShapes = ({ results }: Pick<Project, 'results'>, ids: readonly Id[]) => ids.some((id) => { const one = results[id]; return !one || (one.output && one.kind !== 'cost' && one.kind !== 'commingling') })

interface InFeed {
  routes: readonly { id: string; number: string; name: string; mode: Mode; color: string | null; paths: LngLat[][] }[]
  stops: readonly { id: string; name: string; code: string; at: LngLat; routes: readonly number[] }[]
}
/** The transit routes and stops of a feed, or only some of them by their place among its shapes, one line for each path. */
export function feedShapesOut(layer: FeedLayer, { routes, stops }: InFeed, some: readonly number[]): FileShape[] {
  const own = layerLook(layer).color
  const shapes = [
    ...routes.map(({ id, number, name, mode, color, paths }) => {
      const riders = layer.source.riders?.routes[id]
      return paths.map((path): FileShape => ({ geometry: { type: 'line', path }, name, color: color ?? own, fields: known({ type: 'Transit route', number, mode: MODE_NAMES[mode], miles: round(lengthMi(path), 3), riders: riders?.weekday }) }))
    }),
    ...stops.map(({ id, name, code, at, routes: serving }): FileShape[] => [{
      geometry: { type: 'point', at }, name, color: own,
      fields: known({ type: 'Stop', stop_code: code, routes: serving.map((i) => routes[i]!.number || routes[i]!.name).join(', '), riders: layer.source.riders?.stops[id]?.weekday }),
    }]),
  ]
  return (some.length ? some.flatMap((shape) => shapes[shape] ?? []) : shapes).flat()
}

/** A layer's shapes, or only some of them, with every column they came with. */
export function layerShapesOut(layer: ShapesLayer, data: GeoJSON.FeatureCollection, some: readonly number[]): FileShape[] {
  const features = some.length ? some.flatMap((shape) => data.features[shape] ?? []) : data.features
  const { color } = layerLook(layer)
  return shapesFromGeoJson({ ...data, features }).shapes.map((shape) => ({ ...shape, name: nameIn(shape, layer.source.nameColumn), color: shape.color ?? color }))
}
