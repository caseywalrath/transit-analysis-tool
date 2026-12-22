// KML, read with a small XML reader of its own: there is no DOMParser outside the page.
import type { LngLat } from '../paths.ts'
import { nameField, partShapes, valueOf } from './fields.ts'
import { geometryParts } from './geojson.ts'
import { FileError } from './shapes.ts'
import type { FieldValue, FileShape, FileShapes } from './shapes.ts'

interface Element {
  name: string
  attributes: Map<string, string>
  children: (Element | string)[]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

const decode = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity[0] !== '#') return ENTITIES[entity] ?? whole
    const code = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1))
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })

// Namespace prefixes are dropped: files differ in which ones they use.
const local = (name: string) => name.slice(name.indexOf(':') + 1)

// Comment, CDATA, instruction, doctype, closing tag, opening tag, text.
const TOKEN = new RegExp(
  [
    /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>[]|\[[^\]]*\])*>/,
    /<!\[CDATA\[([\s\S]*?)\]\]>/,
    /<\/([^\s<>]+)\s*>/,
    /<([^\s<>/!?]+)((?:\s+[^\s=<>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/,
    /([^<]+)/,
  ]
    .map(({ source }) => source)
    .join('|'),
  'y',
)

function parseXml(text: string): Element {
  const top: Element = { name: '', attributes: new Map(), children: [] }
  const open = [top]
  const names: string[] = []
  const token = new RegExp(TOKEN)
  const source = text.replace(/^\uFEFF/, '')
  while (token.lastIndex < source.length) {
    const match = token.exec(source)
    if (!match) throw new FileError('unreadable')
    const [, cdata, closing, opening, attributes = '', selfClosing, plain] = match
    const parent = open.at(-1)!
    if (cdata !== undefined) parent.children.push(cdata)
    else if (plain !== undefined) parent.children.push(decode(plain))
    else if (closing !== undefined) {
      if (names.pop() !== closing) throw new FileError('unreadable')
      open.pop()
    } else if (opening !== undefined) {
      const pairs = [...attributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
      const values = pairs.map(([, key, double, single]) => [local(key!), decode(double ?? single ?? '')] as const)
      const element: Element = { name: local(opening), attributes: new Map(values), children: [] }
      parent.children.push(element)
      if (!selfClosing) {
        open.push(element)
        names.push(opening)
      }
    }
  }
  const roots = top.children.filter((child) => typeof child !== 'string' || child.trim())
  const [root] = roots
  if (names.length || roots.length !== 1 || typeof root !== 'object' || root.name !== 'kml') throw new FileError('unreadable')
  return root
}

const elements = (of: Element): Element[] => of.children.filter((child) => typeof child !== 'string')
const children = (of: Element | undefined, name: string): Element[] => (of ? elements(of).filter((child) => child.name === name) : [])
const child = (of: Element | undefined, name: string): Element | undefined => children(of, name)[0]
const descendants = (of: Element): Element[] => elements(of).flatMap((element) => [element, ...descendants(element)])
const textOf = (of: Element | undefined): string => (of ? of.children.map((item) => (typeof item === 'string' ? item : textOf(item))).join('').trim() : '')

type StyleKind = 'IconStyle' | 'LineStyle' | 'PolyStyle'

/** aabbggrr as #rrggbb. */
function styleColor(style: Element | undefined, kind: StyleKind): string | undefined {
  const [, b, g, r] = /^#?[0-9a-f]{2}([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(textOf(child(child(style, kind), 'color'))) ?? []
  return r ? `#${r}${g}${b}`.toLowerCase() : undefined
}

/** Finds the Style in force for a Style or StyleMap, or for a link to a shared one. */
function styleFinder(all: readonly Element[]) {
  const shared = new Map(all.filter(({ name }) => name === 'Style' || name === 'StyleMap').map((element) => [element.attributes.get('id'), element]))
  const linked = (url: string, seen: Set<Element>): Element | undefined => resolve(shared.get(url.slice(url.indexOf('#') + 1)), seen)
  const resolve = (element: Element | undefined, seen = new Set<Element>()): Element | undefined => {
    if (!element || element.name === 'Style') return element
    if (seen.has(element)) return undefined
    seen.add(element)
    const normal = children(element, 'Pair').find((pair) => textOf(child(pair, 'key')) === 'normal')
    return resolve(child(normal, 'Style'), seen) ?? linked(textOf(child(normal, 'styleUrl')), seen)
  }
  return (placemark: Element) => {
    const url = textOf(child(placemark, 'styleUrl'))
    return [resolve(child(placemark, 'Style') ?? child(placemark, 'StyleMap')), url ? linked(url, new Set()) : undefined]
  }
}

const places = (geometry: Element | undefined): number[][] =>
  textOf(child(geometry, 'coordinates'))
    .replace(/\s*,\s*/g, ',')
    .split(/\s+/)
    .filter(Boolean)
    .map((place) => place.split(',').map((part) => parseFloat(part)))

const ringsIn = (polygon: Element, boundary: string) => children(polygon, boundary).flatMap((side) => children(side, 'LinearRing')).map(places)

/** The placemark's points and lines one by one, and all its areas as one geometry, in GeoJSON terms. */
function geometriesOf(placemark: Element) {
  const found: object[] = []
  const areas: number[][][][] = []
  let areasAt = -1
  const visit = (element: Element): void => {
    if (element.name === 'Point') found.push({ type: 'Point', coordinates: places(element)[0] })
    else if (element.name === 'LineString' || element.name === 'LinearRing') found.push({ type: 'LineString', coordinates: places(element) })
    else if (element.name === 'Polygon') {
      if (areasAt < 0) areasAt = found.length
      areas.push([ringsIn(element, 'outerBoundaryIs')[0] ?? [], ...ringsIn(element, 'innerBoundaryIs')])
    } else if (element.name === 'MultiGeometry') elements(element).forEach(visit)
  }
  elements(placemark).forEach(visit)
  if (areas.length) found.splice(areasAt, 0, { type: 'MultiPolygon', coordinates: areas })
  return { type: 'GeometryCollection', geometries: found }
}

const plainText = (html: string): string =>
  decode(html.replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<\/?[a-z!][^>]*>/gi, ''))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[\s]*/g, '\n')
    .trim()

function fieldsOf(placemark: Element): Record<string, FieldValue> {
  const extended = child(placemark, 'ExtendedData')
  const data = [
    ...children(extended, 'Data').map((item) => [item.attributes.get('name'), textOf(child(item, 'value'))] as const),
    ...children(extended, 'SchemaData').flatMap((schema) => children(schema, 'SimpleData')).map((item) => [item.attributes.get('name'), textOf(item)] as const),
  ]
  // Later entries win: the placemark's own name over Data called "name", and Data called "description" over the element.
  const entries = [['description', plainText(textOf(child(placemark, 'description')))] as const, ...data, ['name', textOf(child(placemark, 'name'))] as const]
  return Object.fromEntries(entries.flatMap(([key, value]) => (key && value ? [[key, key === 'name' || key === 'description' ? value : valueOf(value)]] : [])))
}

/** Reads every placemark in KML text. */
export function shapesFromKml(text: string): FileShapes {
  const all = descendants(parseXml(text))
  const stylesOf = styleFinder(all)
  const shapes: FileShape[] = []
  let skipped = 0
  for (const placemark of all.filter(({ name }) => name === 'Placemark')) {
    const parts = geometryParts(geometriesOf(placemark))
    skipped += parts.skipped
    const fields = fieldsOf(placemark)
    const column = nameField(Object.keys(fields))
    const styles = stylesOf(placemark)
    const color = (kind: StyleKind) => styles.map((style) => styleColor(style, kind)).find(Boolean)
    shapes.push(
      ...partShapes(parts.geometries, column === undefined ? undefined : String(fields[column]), undefined, fields).map((shape) => {
        const { type } = shape.geometry
        const found = type === 'point' ? color('IconStyle') : type === 'line' ? color('LineStyle') : (color('PolyStyle') ?? color('LineStyle'))
        return found ? { ...shape, color: found } : shape
      }),
    )
  }
  return { shapes, skipped }
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }

// Control characters are not allowed in XML at all, escaped or not.
const escape = (value: FieldValue): string =>
  String(value)
    .replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, (char) => ESCAPES[char]!)

const coordinates = (path: readonly LngLat[]) => `<coordinates>${path.map(([lng, lat]) => `${lng},${lat}`).join(' ')}</coordinates>`
const boundary = (ring: LngLat[], i: number) => {
  const side = i === 0 ? 'outerBoundaryIs' : 'innerBoundaryIs'
  return `<${side}><LinearRing>${coordinates(ring)}</LinearRing></${side}>`
}

function placemarkText({ geometry, name, color, fields }: FileShape): string {
  // aabbggrr, with the alpha given.
  const paint = (kind: StyleKind, alpha: string, more = '') =>
    `<${kind}><color>${alpha}${color!.slice(5, 7)}${color!.slice(3, 5)}${color!.slice(1, 3)}</color>${more}</${kind}>`
  let shape: string
  let style: () => string
  if (geometry.type === 'point') {
    shape = `<Point>${coordinates([geometry.at])}</Point>`
    style = () => paint('IconStyle', 'ff')
  } else if (geometry.type === 'line') {
    shape = `<LineString>${coordinates(geometry.path)}</LineString>`
    style = () => paint('LineStyle', 'ff', '<width>3</width>')
  } else {
    const areas = geometry.parts.map((rings) => `<Polygon>${rings.map(boundary).join('')}</Polygon>`)
    shape = areas.length === 1 ? areas[0]! : `<MultiGeometry>${areas.join('')}</MultiGeometry>`
    style = () => paint('LineStyle', 'ff', '<width>3</width>') + paint('PolyStyle', '80')
  }
  const data = Object.entries(fields)
    .filter(([key]) => key !== 'name' || name === undefined)
    .map(([key, value]) => `<Data name="${escape(key)}"><value>${escape(value)}</value></Data>`)
  return [
    '<Placemark>',
    name === undefined ? '' : `<name>${escape(name)}</name>`,
    color ? `<Style>${style()}</Style>` : '',
    data.length ? `<ExtendedData>${data.join('')}</ExtendedData>` : '',
    shape,
    '</Placemark>',
  ].join('')
}

/** The shapes as a KML document with the given title. */
export const writeKml = (shapes: readonly FileShape[], title: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n<name>${escape(title)}</name>\n` +
  `${shapes.map((shape) => `${placemarkText(shape)}\n`).join('')}</Document>\n</kml>\n`
