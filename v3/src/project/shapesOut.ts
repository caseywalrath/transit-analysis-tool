// What a map file holds: the shapes of some features, transit routes and layers, with what is known about each.
import { areaSqMi } from '../engines/areas.ts'
import { shapesFromGeoJson } from '../engines/files/geojson.ts'
import type { FieldValue, FileShape, Geometry } from '../engines/files/shapes.ts'
import { lengthMi } from '../engines/paths.ts'
import { bandsOn, tripsOn } from '../engines/schedule.ts'
import { nameIn } from './addShapes.ts'
import { usedBy } from './items.ts'
import { featureLook, layerLook, routeLook } from './looks.ts'
import { MODE_NAMES } from './modes.ts'
import { costOf, directionName, milesOf, runMinutesOf, scheduleOf, tripPath } from './transit.ts'
import type { Feature, Id, Layer, Project, TransitRoute } from './types.ts'

const TYPES = { point: 'Point', stop: 'Stop', site: 'Site', line: 'Line', route: 'Route', polygon: 'Polygon', text: 'Text' }

const round = (value: number, digits: number) => Number(value.toFixed(digits))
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
      type: TYPES[isPoint && feature.role ? feature.role : feature.type],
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

/** Features and transit routes, in the order given. A transit route brings its stops, and stands for the drawings under it. */
export function shapesOut(project: Project, ids: readonly Id[]): FileShape[] {
  const routes = ids.flatMap((id) => project.transitRoutes[id] ?? [])
  const stops = routes.flatMap(({ directions }) => directions.flatMap(({ patterns }) => patterns.flatMap(({ stopIds }) => stopIds)))
  const used = usedBy(project)
  // A drawing chosen by itself is wanted, though a transit route follows it.
  const alone = !routes.length
  const features = [...new Set([...ids, ...stops])].flatMap((id) => {
    const feature = project.features[id]
    return feature && (alone || feature.type === 'point' || !used.has(id)) ? [feature] : []
  })
  return [...routes.flatMap((route) => fromRoute(project, route)), ...features.map((feature) => fromFeature(project, feature))]
}

/** A layer's shapes, or only some of them, with every column they came with. */
export function layerShapesOut(layer: Layer, data: GeoJSON.FeatureCollection, some: readonly number[]): FileShape[] {
  const features = some.length ? some.flatMap((shape) => data.features[shape] ?? []) : data.features
  const { color } = layerLook(layer)
  return shapesFromGeoJson({ ...data, features }).shapes.map((shape) => ({ ...shape, name: nameIn(shape, layer.source.nameColumn), color: shape.color ?? color }))
}
