// Turns the project into what the map draws. Pure: no map here. layers.ts says how each property is painted.
import type { Feature as GeoFeature, Geometry } from 'geojson'
import { get, imageId, SHAPES } from '../engines/pointIcons.ts'
import { membersOf, usedBy } from '../project/items.ts'
import { listedOrder } from '../project/list.ts'
import { featureLook, routeLook, type FullLook } from '../project/looks.ts'
import { drawingsOf, patternsIn, patternsOf, scopeIn, tripPath, WHOLE, type Scope } from '../project/transit.ts'
import type { Feature, Id, LngLat, Project, TransitRoute } from '../project/types.ts'

export type SourceName = 'polygons' | 'lines' | 'points' | 'texts' | 'glow' | 'draft' | 'handles'
export interface Drawn extends GeoFeature {
  properties: { key: string; owner: Id } & Record<string, unknown>
}
export interface Scene extends Record<'polygons' | 'lines' | 'points' | 'texts', Drawn[]> {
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
  const look = featureLook(feature)
  const { id } = feature
  switch (feature.type) {
    case 'point': {
      const icon = imageId(look.icon, look.color)
      return draw(id, id, { type: 'Point', coordinates: feature.at }, { sort, color: look.color, opacity: look.opacity, size: look.size, kind: icon ? 'icon' : feature.role ?? 'dot', icon: icon ?? '', anchor: SHAPES[get(look.icon).shape].anchor })
    }
    case 'line': case 'route': return draw(id, id, lineOf(feature.path), { sort, kind: 'drawing', ...strokeOf(look) })
    // The study area has no fill, so the map inside it stays clear and clickable.
    case 'polygon': return draw(id, id, { type: 'MultiPolygon', coordinates: feature.parts }, { sort, fill: isStudyArea ? 0 : look.opacity * 0.25, ...strokeOf(look) })
    case 'text': return draw(id, id, { type: 'Point', coordinates: feature.at }, { sort, text: feature.text, color: look.color, opacity: look.opacity, size: look.size })
  }
})

/** One line per drawing, however many directions and patterns follow it. */
const drawRoute = remember((route: TransitRoute, sort: number, ...paths: (Feature | undefined)[]): Drawn[] =>
  paths.flatMap((path) => (path?.type === 'line' || path?.type === 'route' ? [draw(`${route.id}|${path.id}`, route.id, lineOf(path.path), { sort, kind: 'transitRoute', ...strokeOf(routeLook(route)) })] : [])))

const pathsOf = (project: Project, route: TransitRoute): (Feature | undefined)[] =>
  drawingsOf(route).map((id) => project.features[id])

/** Everything on the map except what is hidden, by itself, with its group, or with every transit route that uses it. */
function visibleIds(project: Project): Set<Id> {
  const hidden = new Set<Id>()
  for (const [id, group] of Object.entries(project.groups)) if (group.hidden) for (const member of membersOf(project, id)) hidden.add(member)
  for (const item of [...Object.values(project.features), ...Object.values(project.transitRoutes)]) if (item.hidden) hidden.add(item.id)
  for (const [id, routes] of usedBy(project)) if (routes.every((route) => hidden.has(route))) hidden.add(id)
  return new Set([...Object.keys(project.features), ...Object.keys(project.transitRoutes)].filter((id) => !hidden.has(id)))
}

export function buildScene(project: Project): Scene {
  const drawnBy = new Map<Id, Drawn[]>()
  const scene = { polygons: [] as Drawn[], lines: [] as Drawn[], points: [] as Drawn[], texts: [] as Drawn[], of: drawnBy }
  const used = usedBy(project)
  const visible = visibleIds(project)
  // Counted from the bottom, so a new thing on top leaves every other number alone.
  const order = listedOrder(project)
  const place = new Map(order.map((id, i) => [id, order.length - i]))
  for (const feature of Object.values(project.features)) {
    const isPath = used.has(feature.id) && feature.type !== 'point'
    if (!visible.has(feature.id) || isPath) continue
    const drawn = drawFeature(feature, place.get(feature.id) ?? 0, project.study.areaId === feature.id)
    scene[LISTS[feature.type]].push(drawn)
    drawnBy.set(feature.id, [drawn])
  }
  for (const route of Object.values(project.transitRoutes)) {
    if (!visible.has(route.id)) continue
    const drawn = drawRoute(route, place.get(route.id) ?? 0, ...pathsOf(project, route))
    scene.lines.push(...drawn)
    drawnBy.set(route.id, drawn)
  }
  return scene
}
const LISTS = { point: 'points', text: 'texts', polygon: 'polygons', line: 'lines', route: 'lines' } as const

/** The halo around what is selected, and a fainter one around what the pointer is on. Of one transit route, only the part in scope. */
export function buildGlow(project: Project, scene: Scene, selected: readonly Id[], hover: Id | null, scope: Scope = WHOLE): Drawn[] {
  const strong = new Set(selected)
  const hovered = !hover ? [] : project.groups[hover] ? membersOf(project, hover) : [hover]
  const route = selected.length === 1 ? project.transitRoutes[selected[0]!] : undefined
  return [...new Set([...selected, ...hovered])].flatMap((id) => {
    const drawn = scene.of.get(id) ?? []
    if (id !== route?.id || !drawn.length || (scope.direction === null && patternsOf(route).length <= route.directions.length)) return drawn.map((item) => glowOf(item, strong.has(id)))
    return patternsIn(route, scopeIn(route, scope)).map((pattern) => draw(pattern.id, id, lineOf(tripPath(project, pattern)), { strong: true, width: routeLook(route).width, size: 0 }))
  })
}
const glowOf = remember((item: Drawn, strong: boolean): Drawn => {
  const { key, owner, width = 0, size = 0, kind } = item.properties
  // An icon's size is that of the dot it replaces; the picture is about twice as wide.
  return draw(key, owner, item.geometry, { strong, width, size: kind === 'icon' ? Number(size) * 2.2 : size })
})
