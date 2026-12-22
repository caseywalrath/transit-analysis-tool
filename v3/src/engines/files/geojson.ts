// GeoJSON (RFC 7946) to and from file shapes.
import type { LngLat } from '../paths.ts'
import { closeRing, inRange, nameField, partShapes, signedArea, toHex } from './fields.ts'
import { FileError } from './shapes.ts'
import type { FieldValue, FileShape, FileShapes, Geometry } from './shapes.ts'

const GEOMETRIES = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection'])
const COLOR_KEYS = ['color', 'marker-color', 'stroke', 'fill']

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function position(value: unknown): LngLat | undefined {
  const [lng, lat] = list(value)
  if (typeof lng !== 'number' || typeof lat !== 'number' || !Number.isFinite(lng) || !Number.isFinite(lat)) return undefined
  if (!inRange(lng, lat)) throw new FileError('projection')
  return [lng, lat]
}

/** A path, or nothing when any of its places is unusable. */
function positions(value: unknown): LngLat[] | undefined {
  const path = list(value).map(position)
  return path.every((place) => place !== undefined) ? path : undefined
}

/** The shapes one GeoJSON geometry stands for, and how many of its parts could not be used. */
export function geometryParts(geometry: unknown): { geometries: Geometry[]; skipped: number } {
  const geometries: Geometry[] = []
  let skipped = 0

  const point = (value: unknown) => {
    const at = position(value)
    if (at) geometries.push({ type: 'point', at })
    else skipped++
  }
  const line = (value: unknown) => {
    const path = positions(value)
    if (path && path.length >= 2) geometries.push({ type: 'line', path })
    else skipped++
  }
  // Holes of an unusable outer ring go with it, or one of them would be read as the area.
  const area = (value: unknown): LngLat[][] | undefined => {
    const rings: LngLat[][] = []
    for (const [i, raw] of list(value).entries()) {
      const ring = closeRing(positions(raw) ?? [])
      if (ring.length >= 4) rings.push(ring)
      else {
        skipped++
        if (i === 0) return undefined
      }
    }
    return rings.length ? rings : undefined
  }
  const polygon = (areas: unknown[]) => {
    const parts = areas.map(area).filter((rings) => rings !== undefined)
    if (parts.length) geometries.push({ type: 'polygon', parts })
  }
  const visit = (value: unknown): void => {
    if (!isObject(value)) return
    const { type, coordinates } = value
    if (type === 'Point') point(coordinates)
    else if (type === 'MultiPoint') list(coordinates).forEach(point)
    else if (type === 'LineString') line(coordinates)
    else if (type === 'MultiLineString') list(coordinates).forEach(line)
    else if (type === 'Polygon') polygon([coordinates])
    else if (type === 'MultiPolygon') polygon(list(coordinates))
    else if (type === 'GeometryCollection') list(value.geometries).forEach(visit)
  }

  visit(geometry)
  return { geometries, skipped: skipped || (geometries.length ? 0 : 1) }
}

function featureShapes(geometry: unknown, properties: unknown): FileShapes {
  const all = isObject(properties) ? properties : {}
  const color = COLOR_KEYS.map((key) => toHex(all[key])).find(Boolean)
  const fields: Record<string, FieldValue> = Object.fromEntries(
    Object.entries(all)
      .filter(([key, value]) => !COLOR_KEYS.includes(key) && value !== null && value !== undefined && value !== '')
      .map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value) : (value as FieldValue)]),
  )
  const column = nameField(Object.keys(fields))
  const { geometries, skipped } = geometryParts(geometry)
  return { shapes: partShapes(geometries, column === undefined ? undefined : String(fields[column]), color, fields), skipped }
}

/** NAD 83 counts too: it is what most agencies in the United States publish, and is within two meters. */
const isLngLatCrs = (crs: unknown): boolean => {
  const name = isObject(crs) && isObject(crs.properties) ? crs.properties.name : undefined
  return typeof name === 'string' && /(CRS84|EPSG:(?:[\d.]*:)?(?:4326|4269))$/i.test(name)
}

/** Reads parsed GeoJSON: a collection, one feature or a bare geometry. */
export function shapesFromGeoJson(data: unknown): FileShapes {
  if (!isObject(data)) throw new FileError('unreadable')
  if (data.crs !== undefined && data.crs !== null && !isLngLatCrs(data.crs)) throw new FileError('projection')
  let features: unknown[]
  if (data.type === 'FeatureCollection' && Array.isArray(data.features)) features = data.features
  else if (data.type === 'Feature') features = [data]
  else if (typeof data.type === 'string' && GEOMETRIES.has(data.type)) features = [{ geometry: data }]
  else throw new FileError('unreadable')

  const read = features.map((feature) => (isObject(feature) ? featureShapes(feature.geometry, feature.properties) : featureShapes(null, null)))
  return { shapes: read.flatMap((one) => one.shapes), skipped: read.reduce((sum, one) => sum + one.skipped, 0) }
}

const wind = (ring: LngLat[], counterclockwise: boolean): LngLat[] => (signedArea(ring) > 0 === counterclockwise ? ring : ring.toReversed())

function featureOf({ geometry, name, color, fields }: FileShape): GeoJSON.Feature {
  let out: GeoJSON.Geometry
  let colors: Record<string, string | undefined>
  if (geometry.type === 'point') {
    out = { type: 'Point', coordinates: geometry.at }
    colors = { 'marker-color': color }
  } else if (geometry.type === 'line') {
    out = { type: 'LineString', coordinates: geometry.path }
    colors = { stroke: color }
  } else {
    const parts = geometry.parts.map((rings) => rings.map((ring, i) => wind(ring, i === 0)))
    out = parts.length === 1 ? { type: 'Polygon', coordinates: parts[0]! } : { type: 'MultiPolygon', coordinates: parts }
    colors = { stroke: color, fill: color }
  }
  // What the shape itself says wins over a field of the same key.
  const own = Object.entries({ name, ...colors }).filter(([, value]) => value !== undefined)
  const taken = new Set(own.map(([key]) => key))
  return { type: 'Feature', geometry: out, properties: Object.fromEntries([...own, ...Object.entries(fields).filter(([key]) => !taken.has(key))]) }
}

/** The shapes as a FeatureCollection, with simplestyle color properties. */
export const toGeoJson = (shapes: readonly FileShape[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: shapes.map(featureOf) })
