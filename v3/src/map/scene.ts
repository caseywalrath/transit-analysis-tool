import { isStudyArea, resultHidden } from '../project/studyAreas.ts'
// Turns the project into what the map draws. Pure: no map here. layers.ts says how each property is painted.
import type { Feature as GeoFeature, Geometry, MultiLineString } from 'geojson'
import { edgeOf, FAINT, noDataOn, resultLook, shownResult } from '../analyses/looks.ts'
import type { ChosenCorridors } from '../corridors.ts'
import { routeShown } from '../feeds.ts'
import type { AdaStep } from '../data/adaArea.ts'
import type { FileShape } from '../engines/files/shapes.ts'
import { bearing } from '../engines/paths.ts'
import { get, imageId, SHAPES } from '../engines/pointIcons.ts'
import type { Walked } from '../engines/streets.ts'
import { arrowId } from './arrow.ts'
import { markOn } from '../project/colors.ts'
import { membersOf, usedBy, visibleIds } from '../project/items.ts'
import type { TripTo } from '../data/tripTo.ts'
import { NETWORK_COLORS, type NetworkView } from '../project/mapInteraction.ts'
import { listedOrder } from '../project/list.ts'
import { featureLook, routeLook, type FullLook } from '../project/looks.ts'
import { ridersOf } from '../project/riders.ts'
import { drawingsOf, patternsIn, patternsOf, scopeIn, tripPath, WHOLE, type Scope } from '../project/transit.ts'
import { textBox } from '../textBox.ts'
import { placesOf } from '../project/travelshed.ts'
import { shapesOf, type Shown } from '../timeline.ts'
import type { Feature, Id, LngLat, Project, Result, ResultOf, TransitRoute } from '../project/types.ts'

export type SourceName = 'results' | 'flow' | 'replay' | 'trip' | 'polygons' | 'lines' | 'points' | 'texts' | 'near' | 'glow' | 'preview' | 'draft' | 'handles'
export interface Drawn extends GeoFeature {
  properties: { key: string; owner: Id } & Record<string, unknown>
}
export interface Scene extends Record<'results' | 'polygons' | 'lines' | 'points' | 'texts', Drawn[]> {
  /** What was drawn for each feature or transit route that is not hidden. */
  of: ReadonlyMap<Id, readonly Drawn[]>
}

export const draw = (key: string, owner: Id, geometry: Geometry, properties: Record<string, unknown>): Drawn => ({ type: 'Feature', geometry, properties: { key, owner, ...properties } })
const lineOf = (path: readonly LngLat[]): Geometry => ({ type: 'LineString', coordinates: path as LngLat[] })
const strokeOf = ({ color, width, opacity, dash }: FullLook) => ({ color, width, opacity, dash: dash ?? 'solid' })

/** Repeats the last answer while nothing it was made from has changed, so the map can tell by identity what to redraw. */
function remember<Key extends object, Rest extends readonly unknown[], Answer>(make: (key: Key, ...rest: Rest) => Answer): (key: Key, ...rest: Rest) => Answer {
  const known = new WeakMap<Key, { rest: Rest; answer: Answer }>()
  return (key, ...rest) => {
    const last = known.get(key)
    if (last && last.rest.length === rest.length && last.rest.every((value, i) => Object.is(value, rest[i]))) return last.answer
    const answer = make(key, ...rest)
    known.set(key, { rest, answer })
    return answer
  }
}

const drawFeature = remember((feature: Feature, sort: number, isStudyArea: boolean): Drawn => {
  const look = featureLook(feature, isStudyArea)
  const { id } = feature
  switch (feature.type) {
    case 'point': {
      const icon = imageId(look.icon, look.color)
      return draw(id, id, { type: 'Point', coordinates: feature.at }, { sort, color: look.color, opacity: look.opacity, size: look.size, kind: icon ? 'icon' : feature.role ?? 'dot', icon: icon ?? '', anchor: SHAPES[get(look.icon).shape].anchor })
    }
    case 'line': case 'route': return draw(id, id, lineOf(feature.path), { sort, kind: 'drawing', ...strokeOf(look) })
    case 'polygon': return draw(id, id, { type: 'MultiPolygon', coordinates: feature.parts }, { sort, fill: look.fill, ...strokeOf(look) })
    case 'text': return draw(id, id, { type: 'Point', coordinates: feature.at }, { sort, text: textBox(feature, look.size).lines.join('\n'), color: look.color, opacity: look.opacity, size: look.size, ...(look.atZoom !== undefined && { atZoom: look.atZoom }) })
  }
})

/** One line per drawing, however many directions and patterns follow it. */
const drawRoute = remember((route: TransitRoute, sort: number, changes: boolean, ...paths: (Feature | undefined)[]): Drawn[] =>
  paths.flatMap((path) => (path?.type === 'line' || path?.type === 'route' ? [draw(`${route.id}|${path.id}`, route.id, lineOf(path.path), { sort, kind: 'transitRoute', ...strokeOf(routeLook(route)), ...(changes && { color: NETWORK_COLORS[route.network ?? 'proposed'] }) })] : [])))

/** Its classes in their colors. Areas of a profile have thin edges between them, and the others an edge around them. `isUnder` is
    for a peak extent with what is in service over it, and for a Travelshed with the areas of some of its places. */
const drawResult = remember((result: Result, sort: number, dark: boolean, isUnder: boolean): Drawn[] => {
  const { classes, shapes, lines, places, marks } = shownResult(result, dark)
  const { opacity } = resultLook(result)
  const drawn = lines.flatMap((line, i) => (line.paths.length ? [{ ...line, shape: line.shape ?? i }] : []))
  // Lines over a map of areas are easier to follow than the areas are.
  const lineOpacity = marks ? Math.max(opacity, OVER_AREAS) : opacity
  const isMosaic = !['adaArea', 'coverage', 'reach'].includes(result.kind)
  const colorOf = (at: number | null) => (at === null ? noDataOn(dark) : classes[at]!.color)
  return [
    ...shapes.map(({ key, at, parts, row: shape }) =>
      draw(`${result.id}|${key}`, result.id, { type: 'MultiPolygon', coordinates: parts }, { sort, shape, at, color: colorOf(at), fill: isUnder ? opacity * FAINT : opacity, edge: isUnder && result.kind === 'adaArea' ? edgeOf(colorOf(at), dark) : isMosaic ? (dark ? '#23262a' : '#ffffff') : colorOf(at), width: isUnder ? (result.kind === 'adaArea' ? 2 : 0) : isMosaic ? 0.6 : 1.2 })),
    // Whoever asks for what is left out sees it alone.
    ...(result.kind === 'coverage' && result.output?.outside?.length ? [draw(`${result.id}|outside`, result.id, { type: 'MultiPolygon', coordinates: result.output.outside }, { sort, at: classes.length, isAlone: true, color: noDataOn(dark), fill: opacity, edge: noDataOn(dark), width: 1.2 })] : []),
    // The best on top.
    ...drawn.flatMap(({ key, at, paths, width, ends, shape }) => (width === undefined ? [] : [directionOf(paths[0]!, draw(`${result.id}|${key} to`, result.id, { type: 'Point', coordinates: [0, 0] }, { sort: sort - shape / 10_000, shape, at, ends, kind: 'direction', icon: arrowId(colorOf(at)), fill: lineOpacity * strengthOf(width), size: Math.max(ARROW, 1.7 * widthOf(width)) }))])),
    ...drawn.flatMap(({ key, paths, amount, said, ends, shape }) => { const [path] = paths; const place = { type: 'Point' as const, coordinates: path![Math.floor(path!.length / 2)]! }; return [
      ...(amount ? [draw(`${result.id}|${key} amount`, result.id, place, { sort: sort - shape / 10_000, shape, ends, kind: 'amount', text: amount })] : []),
      ...(said ? [draw(`${result.id}|${key} said`, result.id, place, { shape, ends, kind: 'said', text: said, anchor: besideOf(path!) })] : []),
    ] }),
    ...places.map(({ key, name, at, shape }, i) => draw(`${result.id}|${key}`, result.id, { type: 'Point', coordinates: at }, { sort: sort - i / 10_000, shape, kind: 'place', name, id: key, fill: opacity })),
    ...drawn.map(({ key, at, paths, width, ends, shape }) => draw(`${result.id}|${key}`, result.id, { type: 'MultiLineString', coordinates: paths }, { sort: sort - shape / 10_000, shape, at, ...(ends && { ends }), color: colorOf(at), fill: width === undefined ? lineOpacity : lineOpacity * strengthOf(width), width: width !== undefined ? widthOf(width) : result.kind === 'frequency' ? WIDTHS[at!]! : LINE })),
  ]
})
/** Where text at the middle of a line leaves the line free: below one that runs across, and to the right of one that runs up. */
const besideOf = (path: LngLat[]): 'top' | 'left' => { const [[x1, y1], [x2, y2]] = [path[0]!, path.at(-1)!]; return Math.abs(x2 - x1) * Math.cos((y1 * Math.PI) / 180) > Math.abs(y2 - y1) ? 'top' : 'left' }
/** Of a line that stands for an amount, at least and at most. */
const AMOUNT = [2, 16] as const
const widthOf = (share: number) => Math.max(AMOUNT[0], AMOUNT[1] * share)
/** The smaller ones are lighter, so that the largest are seen first. */
const strengthOf = (share: number) => 0.45 + 0.55 * Math.sqrt(share)
/** How opaque lines are at least, over areas with colors. */
const OVER_AREAS = 0.85
/** At least this wide. */
const ARROW = 11
/** Where the line ends. */
function directionOf(path: readonly LngLat[], arrow: Drawn): Drawn {
  const [from, to] = [path.at(-2)!, path.at(-1)!]
  return { ...arrow, geometry: { type: 'Point', coordinates: to }, properties: { ...arrow.properties, turn: bearing(from, to) ?? 0 } }
}
/** What is in service at the time that the timeline is at, over the peak extent. */
export function buildMoment({ results }: Scene, { result, step }: Shown, dark: boolean): Drawn[] {
  const under = results.find(({ properties }) => properties.owner === result.id)
  return step ? drawStep(result, step, Number(under?.properties.sort ?? 0) + 0.5, dark) : []
}
const drawStep = remember((result: ResultOf<'adaArea'>, step: AdaStep, sort: number, dark: boolean): Drawn[] => {
  const { classes } = shownResult(result, dark)
  const { opacity } = resultLook(result)
  const shapes = shapesOf(step)
  return shapes.flatMap((parts, i) => {
    // Gained, kept and lost are classes of the answer too.
    const [at, color] = [shapes.length > 1 ? i : classes.length, classes[i]!.color]
    return parts.length ? [draw(`${result.id}|now ${i}`, result.id, { type: 'MultiPolygon', coordinates: parts }, { sort, at, color, fill: opacity, edge: color, width: 1.2 })] : []
  })
})
/** The areas of the chosen places of a Travelshed, over that of all of them, with an edge around each time. */
export function buildOwnAreas({ results }: Scene, result: ResultOf<'reach'>, chosen: readonly number[], dark: boolean): Drawn[] {
  const { classes } = shownResult(result, dark)
  const { opacity } = resultLook(result)
  const sort = Number(results.find(({ properties }) => properties.owner === result.id)?.properties.sort ?? 0) + 0.5
  const ids = placesOf(result)
  return chosen.flatMap((place) => (result.output!.each[ids[place] ?? ''] ?? []).flatMap(({ parts }, at) => (parts?.length
    ? [draw(`${result.id}|own ${place} ${at}`, result.id, { type: 'MultiPolygon', coordinates: parts }, { sort, at, color: classes[at]!.color, fill: opacity, edge: edgeOf(classes[at]!.color, dark), width: 1.6 })] : [])))
}
/** The corridors of the transit routes that make a part of an ADA service area, each in the color of its transit route and with its path. */
export function buildCorridors(project: Project, { results }: Scene, { result, chosen }: ChosenCorridors): Drawn[] {
  const sort = Number(results.find(({ properties }) => properties.owner === result.id)?.properties.sort ?? 0) + 0.6
  const drawn = chosen.map(({ key, parts, paths }) => ({ key: `${result.id}|corridor ${key}`, color: routeShown(project, key)?.color ?? NETWORK_COLORS.both, parts, paths }))
  return [
    ...drawn.map(({ key, color, parts }) => draw(key, result.id, { type: 'MultiPolygon', coordinates: parts }, { sort, color, fill: CORRIDOR, edge: color, width: 2 })),
    ...drawn.map(({ key, color, paths }) => draw(`${key} path`, result.id, { type: 'MultiLineString', coordinates: paths }, { sort, color, fill: 1, width: LINE })),
  ]
}
/** Many may lie over each other. */
const CORRIDOR = 0.14
/** The halo around the places themselves. Around their areas it would hide what is in them, since those by transit have many edges. */
export const buildOwnGlow = ({ of }: Scene, result: ResultOf<'reach'>, chosen: readonly number[]): Drawn[] =>
  chosen.flatMap((place) => (of.get(placesOf(result)[place] ?? '') ?? []).map((item) => glowOf(item, true)))
/** Of a transit route that a result colors. */
const LINE = 4
/** Of a street, from the most frequent. */
const WIDTHS = [6, 5, 4, 3, 2]
/** How wide a dot is without counts, with the fewest riders and with the most. */
const DOT = { usual: 9, least: 5, most: 26 }
/** `riders` are those at each stop, as text so that it can be told whether they changed. */
const drawDots = remember((result: ResultOf<'stops'>, sort: number, riders: string, dark: boolean): Drawn[] => {
  const { classes, dots } = shownResult(result, dark)
  const { opacity } = resultLook(result)
  const counted = riders ? riders.split(',').map((one) => (one ? Number(one) : null)) : []
  const most = counted.reduce((a: number, b) => Math.max(a, b ?? 0), 0)
  return dots.map(({ key, at, place, share }, i) => {
    // As much area as riders, so that twice as many look like twice as many.
    const part = share !== undefined ? share : most ? (counted[i] ?? 0) / most : null
    const size = part === null ? DOT.usual : Math.max(DOT.least, DOT.most * Math.sqrt(part))
    // Small ones on top of large ones.
    return draw(`${result.id}|${key}`, result.id, { type: 'Point', coordinates: place }, { sort: sort - size / 1000, shape: i, at, color: at === null ? noDataOn(dark) : classes[at]!.color, fill: opacity, size })
  })
})
function ridersAt(project: Project, { inputs: { day = project.study.day }, output }: ResultOf<'stops'>): string {
  const all = (output?.stops ?? []).map(({ key }) => ridersOf(project, key)?.[day])
  return all.some((one) => one) ? all.join() : ''
}

const pathsOf = (project: Project, route: TransitRoute): (Feature | undefined)[] =>
  drawingsOf(route).map((id) => project.features[id])

/** `dark` is for a dark base map. `under` is the result that something is drawn over by the time of day. */
export function buildScene(project: Project, network: NetworkView = 'all', dark = false, under: Id | null = null): Scene {
  const drawnBy = new Map<Id, Drawn[]>()
  const scene = { results: [] as Drawn[], polygons: [] as Drawn[], lines: [] as Drawn[], points: [] as Drawn[], texts: [] as Drawn[], of: drawnBy }
  const used = usedBy(project)
  const visible = visibleIds(project, network)
  // Counted from the bottom, so a new thing on top leaves every other number alone.
  const order = listedOrder(project)
  const place = new Map(order.map((id, i) => [id, order.length - i]))
  for (const result of Object.values(project.results)) if (!resultHidden(project, result)) scene.results.push(...result.kind === 'stops' ? drawDots(result, place.get(result.id) ?? 0, ridersAt(project, result), dark) : drawResult(result, place.get(result.id) ?? 0, dark, result.id === under))
  for (const feature of Object.values(project.features)) {
    const isPath = used.has(feature.id) && feature.type !== 'point'
    if (!visible.has(feature.id) || isPath || (feature.type === 'polygon' && feature.boundaryHidden)) continue
    const drawn = drawFeature(feature, place.get(feature.id) ?? 0, isStudyArea(project, feature.id))
    scene[LISTS[feature.type]].push(drawn)
    drawnBy.set(feature.id, [drawn])
  }
  for (const route of Object.values(project.transitRoutes)) {
    if (!visible.has(route.id)) continue
    const drawn = drawRoute(route, place.get(route.id) ?? 0, network === 'changes', ...pathsOf(project, route))
    scene.lines.push(...drawn)
    drawnBy.set(route.id, drawn)
  }
  return scene
}
const LISTS = { point: 'points', text: 'texts', polygon: 'polygons', line: 'lines', route: 'lines' } as const

/** The halo around what is selected, and a fainter one around what the pointer is on. Of one transit route, only the part in scope. */
/** What is written at an arrow, and its head, have no halo of their own. */
const UNLIT = new Set(['direction', 'amount', 'said'])
/** The halo around some shapes of a result. */
export const buildShapeGlow = ({ results }: Scene, id: Id, shapes: readonly number[]): Drawn[] =>
  results.flatMap((item) => (item.properties.owner === id && shapes.includes(item.properties.shape as number) && !UNLIT.has(String(item.properties.kind)) ? [glowOf(item, true)] : []))
/** One line between two places that someone chose, and the keys of the others. `line` is null when several are chosen. */
export interface Chosen { line: { item: Drawn; path: LngLat[]; width: number; color: string } | null; /** What is written at it. */ said: Drawn | null; back: string[] }
/** Null unless they are lines that lead somewhere. */
export function buildChosen({ results }: Scene, id: Id, shapes: readonly number[]): Chosen | null {
  const own = results.filter(({ properties }) => properties.owner === id && properties.shape !== undefined)
  if (!own.some(({ properties }) => properties.kind === 'direction')) return null
  const places = new Map(own.flatMap(({ properties: { kind, shape, id: place } }) => (kind === 'place' ? [[shape as number, place as string] as const] : [])))
  const isLine = new Set(own.flatMap(({ properties }) => (properties.ends ? [properties.shape as number] : [])))
  // A place stands for every line to and from it, unless it is one end of a single line.
  const pointed = new Set(shapes.flatMap((shape) => (places.has(shape) && !isLine.has(shape) ? [places.get(shape)!] : [])))
  const endsOf = ({ properties }: Drawn) => (properties.ends ?? []) as string[]
  const isTo = (item: Drawn) => endsOf(item).some((end) => pointed.has(end))
  const near = new Set(own.filter(isTo).flatMap(endsOf))
  const isChosen = (item: Drawn) => shapes.includes(item.properties.shape as number) || isTo(item) || (item.properties.kind === 'place' && near.has(item.properties.id as string))
  const [line, ...more] = own.filter((item) => isChosen(item) && item.geometry.type === 'MultiLineString')
  if (!line) return null
  const said = more.length ? undefined : own.find((item) => item.properties.kind === 'said' && isChosen(item))
  // Its own amount is in that text.
  return { line: more.length ? null : flowOf(line), said: said ?? null, back: own.filter((item) => !isChosen(item) || (said && item.properties.kind === 'amount')).map(({ properties }) => properties.key) }
}
/** A third as wide as the line, in what shows on its color. */
const flowOf = remember((line: Drawn): NonNullable<Chosen['line']> => {
  const { key, owner, color, width } = line.properties
  const path = (line.geometry as MultiLineString).coordinates[0] as LngLat[]
  const own = Math.max(1.6, 0.34 * Number(width))
  return { item: draw(key, owner, { type: 'LineString', coordinates: path }, { width: own }), path, width: own, color: markOn(String(color)) }
})
export function buildGlow(project: Project, scene: Scene, selected: readonly Id[], hover: Id | null, scope: Scope = WHOLE): Drawn[] {
  const strong = new Set(selected)
  const hovered = !hover ? [] : project.groups[hover] ? membersOf(project, hover) : [hover]
  const route = selected.length === 1 ? project.transitRoutes[selected[0]!] : undefined
  return [...new Set([...selected, ...hovered])].flatMap((id) => {
    const drawn = scene.of.get(id) ?? []
    // The one selected label has a frame.
    if (selected.length === 1 && id === selected[0] && project.features[id]?.type === 'text') return []
    if (id !== route?.id || !drawn.length || (scope.direction === null && patternsOf(route).length <= route.directions.length)) return drawn.map((item) => glowOf(item, strong.has(id)))
    return patternsIn(route, scopeIn(route, scope)).map((pattern) => draw(pattern.id, id, lineOf(tripPath(project, pattern)), { strong: true, width: routeLook(route).width, size: 0 }))
  })
}
const glowOf = remember((item: Drawn, strong: boolean): Drawn => {
  const { key, owner, width = 0, size = 0, kind } = item.properties
  // An icon's size is that of the dot it replaces; the picture is about twice as wide.
  return draw(key, owner, item.geometry, { strong, width, size: kind === 'icon' ? Number(size) * 2.2 : size })
})

/** Shapes from a file that are not added yet. */
export const buildPreview = (shapes: readonly FileShape[]): Drawn[] => shapes.map(({ geometry }, i) => {
  const kind = geometry.type
  return draw(String(i), '', kind === 'point' ? { type: 'Point', coordinates: geometry.at } : kind === 'line' ? lineOf(geometry.path) : { type: 'MultiPolygon', coordinates: geometry.parts }, { kind })
})

/** The trip to a spot: rides in the colors of their routes, past each stop, and walks as straight lines. */
export function buildTrip(project: Project, id: Id, spot: LngLat, trip: TripTo | null | undefined, from: LngLat | null, isTo = false): Drawn[] {
  const end = draw('spot', id, { type: 'Point', coordinates: spot }, { kind: 'spot' })
  if (!trip) return [end]
  const [start, last] = isTo ? [spot, from] : [from, spot]
  const walks = [start, ...trip.steps.flatMap(({ path }) => [path[0] ?? null, path.at(-1) ?? null]), last]
  return [
    ...trip.steps.flatMap(({ route, path }, i) => (path.length > 1 ? [draw(`ride ${i}`, id, lineOf(path), { kind: 'ride', color: routeShown(project, route)?.color ?? NETWORK_COLORS.both })] : [])),
    ...walks.flatMap((at, i) => { const next = walks[i + 1]; return i % 2 === 0 && at && next ? [draw(`walk ${i}`, id, lineOf([at, next]), { kind: 'walk' })] : [] }),
    end,
  ]
}

/** The area around some points and lines, and the streets walked to fill it, in the color of the first. A stop's own gray would hardly show. */
export function buildNear({ parts, streets }: { parts: LngLat[][][] | null; streets: readonly Walked[] }, first: Feature): Drawn[] {
  const { color } = featureLook(first.type === 'point' ? { ...first, role: null } : first)
  const { id } = first
  return [
    ...(parts?.length ? [draw('area', id, { type: 'MultiPolygon', coordinates: parts }, { kind: 'area', color })] : []),
    ...streets.map((street) => draw(`street:${street.id}`, id, { type: 'MultiLineString', coordinates: street.paths }, { kind: street.closed ? 'closed' : 'street', color, street: street.id, name: street.name ?? '' })),
  ]
}
