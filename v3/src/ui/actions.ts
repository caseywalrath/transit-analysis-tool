import { newName } from '../resultNames.ts'
import { activeArea, areaState, type SetUp } from '../areaState.ts'
import { isStudyArea, parentArea, resultHidden, studyAreas, moveToArea } from '../project/studyAreas.ts'
// What can be done to the selected things. The right-click menu, the ⋯ menu and the keyboard all come here.
import { Accessibility, ArrowRightLeft, Ban, BusFront, ChartColumn, ChartNoAxesColumn, CircleDollarSign, CircleDot, Combine, Copy, Eye, EyeOff, Group, Hexagon, Layers, ListPlus, ListTree, ListX, Maximize, Pencil, PencilLine, Percent, Plus, RefreshCw, Repeat2, RotateCcw, Scale, Scissors, Slash, Spline, TicketCheck, Timer, Trash2, Ungroup, UsersRound, Van, Waypoints, type LucideIcon } from 'lucide-react'
import { ANALYSES, HEADINGS, isPlace, isPoint, isRoute, isStop } from '../analyses/index.ts'
import { isDrawn } from '../analyses/looks.ts'
import { streetsAlong } from '../data/crossStreets.ts'
import { crossings, placeStops as stopsAlong } from '../engines/stopPlacing.ts'
import { keysChosen, openedFeed, thingAt } from '../feeds.ts'
import { namedPlaces } from '../layerData.ts'
import { nextName } from '../project/add.ts'
import { canRemove, groupItems, removeItems, replaceInResults, setHidden, ungroup } from '../project/arrange.ts'
import { newId } from '../project/create.ts'
import { duplicateItems } from '../project/duplicate.ts'
import { hasRows } from '../analyses/looks.ts'
import { itemOf, nameOf, usedBy } from '../project/items.ts'
import { hasRoutes, isFeed, isShapes } from '../project/routes.ts'
import { addPointAt, editable, handlesOf, isPath, isShape, legNear, mergePaths, mergePolygons, nearestOn, removeHandle, setBend, setFollows, sideNear, splitPath, USUAL_BEND, type PathFeature } from '../project/shape.ts'
import { addPath, addPattern, drawingAt, drawingsOf, makeTransitRoute, patternsIn, removePattern, scopeIn, setStops, splitTransitRoute, unmakeTransitRoute, WHOLE, type Scope } from '../project/transit.ts'
import type { AnalysisKind, Feature, Id, LngLat, PolygonFeature, Project } from '../project/types.ts'
import { addResult, isLarge, results, runResult, showResult } from '../results.ts'
import { store } from '../session.ts'
import { canOpenLegends, openLegends } from '../legendState.ts'
import { mapCommands, select, view, type Street, type Tool } from '../view.ts'
import { ABOUT, NEEDS } from './about.ts'
import { stopAdding } from './add/adding.ts'
import { refreshPlaces } from './add/places.ts'
import type { MenuItem } from './controls/Menu.tsx'
import { noteUse } from './search/used.ts'
import { resultToReopen, sameAbout } from './reopen.ts'
import { needsSetup } from './setup.ts'
import { copyFeedRoute, toggleFeedRoutes, togglePlaces } from './feedActions.ts'
import { groupOf, visibility } from './visibility.ts'

const groupable = (project: Project, ids: readonly Id[]) => ids.length > 1 && ids.every((id) => project.features[id] || project.transitRoutes[id])

/** Starts renaming in the list. A drawing or stop of a transit route has no row, so its name field in the details is used. */
export function startRename(id: Id): void {
  if (!usedBy(store.get()).has(id)) return view.set({ renaming: id, listOpen: true, menu: null })
  view.set({ settingsOpen: false, linkOpen: false })
  // Its details may only now be coming back.
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.details-name input')?.focus())
}

export function deleteItems(ids: readonly Id[]): void {
  if (!ids.length || !canRemove(store.get(), ids)) return
  const project = store.get()
  if (Object.values(project.results).some(result => ids.includes(parentArea(project, result) ?? ''))) {
    areaState.set({ request: { type: 'remove', ids } })
    return
  }
  store.edit('Delete', (draft) => removeItems(draft, ids))
  select([])
}

/** Those that can be on the map. */
const onMap = ({ results }: Project, ids: readonly Id[]) => ids.filter((id) => !results[id] || isDrawn(results[id]))
/** Hides them, or shows them when none of them can be seen. */
export function toggleHidden(all: readonly Id[]): void {
  const project = store.get()
  const ids = onMap(project, all)
  if (!ids.length) return
  const { hidden, targets } = visibility(project, ids)
  store.edit(hidden ? 'Show' : 'Hide', (draft) => setHidden(draft, targets, !hidden))
}

function makeGroup(ids: readonly Id[]): void {
  const id = newId()
  store.edit('Group', (draft) => groupItems(draft, id, 'Group', ids))
  startRename(id)
}

/** Choosing the active tool again goes back to Select. */
export const chooseTool = (tool: Tool): void => view.set({ tool: view.get().tool === tool ? 'select' : tool })
/** For picking things in a list, which leaves drawing. Call before selecting: leaving a tool selects what it drew. */
export const leaveDrawing = (): void => view.set({ tool: 'select' })

/** How far a copy lands from its original, right and down. */
const COPY_PIXELS = 16
const canCopy = (project: Project, id: Id): boolean => !!(project.features[id] || project.transitRoutes[id] || project.results[id]) || isFeed(project.layers[id])
export function duplicate(ids: readonly Id[]): void {
  const project = store.get()
  if (!ids.length || !ids.every((id) => canCopy(project, id))) return
  const [lng, lat] = view.get().pixel
  let made: Id[] = []
  store.edit('Duplicate', (draft) => { made = duplicateItems(draft, ids, [lng * COPY_PIXELS, -lat * COPY_PIXELS]) })
  select(made)
}

/** Removes the chosen point of a drawing, or null when there is none that can go. */
function pointRemoval(project: Project): (() => void) | null {
  const { handle, selected, drawingId } = view.get()
  const shape = handle && editable(project, selected, drawingId)
  // Undo can leave the chosen point pointing past the end.
  if (!shape || shape.locked || shape.unselectable || !handlesOf(shape).some(({ handle: h }) => h.index === handle.index && h.part === handle.part && h.ring === handle.ring)) return null
  const result = removeHandle(shape, handle)
  return result && (() => {
    store.edit('Delete point', (draft) => { draft.features[shape.id] = result })
    view.set({ handle: null })
  })
}

/** Delete and Backspace: the chosen point alone when there is one, else what is selected. */
export function deleteChosen(): void {
  if (view.get().handle) pointRemoval(store.get())?.()
  else deleteItems(view.get().selected)
}

/** "Colfax 2" beside "Colfax". */
function numberedName(project: Project, name: string): string {
  const word = name.replace(/ \d+$/, '')
  const next = nextName(project, word)
  return next === `${word} 1` ? `${word} 2` : next
}

/** The one drawing that a click there is about: the selected one, or of a transit route the one nearest to it. */
function drawnAt(project: Project, ids: readonly Id[], spot: LngLat): Feature | undefined {
  const route = project.transitRoutes[ids[0]!]
  return ids.length === 1 ? project.features[route ? drawingAt(project, route, spot) : ids[0]!] : undefined
}
/** Cuts the selected line or transit route in two at the chosen point, else nearest to where the menu was opened. */
function splitting(project: Project, ids: readonly Id[], spot: LngLat): (() => void) | null {
  const feature = drawnAt(project, ids, spot)
  const route = project.transitRoutes[ids[0]!]
  if (!isPath(feature) || (route ? drawingsOf(route).length > 1 || usedBy(project).get(feature.id)!.length > 1 : usedBy(project).has(feature.id))) return null
  const { handle } = view.get()
  const cut = handle ? { segIndex: feature.type === 'route' ? feature.waypoints[handle.index]! : handle.index, t: 0 } : nearestOn(feature.path, spot)
  const pieces = splitPath(feature, cut, newId())
  if (pieces && route) return () => {
    let made: Id | null = null
    store.edit('Split', (draft) => {
      made = splitTransitRoute(draft, route.id, pieces)
      if (made) draft.transitRoutes[made]!.name = numberedName(draft, route.name)
    })
    select(made ? [route.id, made] : [route.id])
  }
  return pieces && (() => {
    const [first, second] = pieces
    store.edit('Split', (draft) => {
      draft.features[first.id] = first
      draft.features[second.id] = { ...second, name: numberedName(draft, first.name) }
      draft.order.splice(draft.order.indexOf(first.id) + 1, 0, second.id)
    })
    select([first.id, second.id])
  })
}

/** Sends the stretch of a line where the menu was opened along streets, or straight. A transit route has the lines it follows. */
function following(project: Project, ids: readonly Id[], spot: LngLat): MenuItem | null {
  const feature = drawnAt(project, ids, spot)
  if (!isPath(feature) || ('walkLink' in feature && feature.walkLink)) return null
  const { leg, follows } = legNear(feature, spot)
  return {
    label: 'Follow streets', icon: Waypoints, checked: follows,
    onSelect: () => store.edit(follows ? 'Straighten' : 'Follow streets', (draft) => { draft.features[feature.id] = setFollows(feature, leg, !follows) }),
  }
}

/** Right-clicks this close to a side of a polygon, in pixels, are about that side. */
const AT_SIDE = 8
const FEET_PER_DEGREE = 364_800
/** Curves the stretch of a line or side of a polygon where the menu was opened, or straightens it. */
function bending(project: Project, ids: readonly Id[], spot: LngLat): MenuItem | null {
  const feature = drawnAt(project, ids, spot)
  if (!isShape(feature) || feature.locked || feature.unselectable || ('walkLink' in feature && feature.walkLink)) return null
  const side = sideNear(feature, spot)
  if (feature.type === 'polygon' && side.away > AT_SIDE * view.get().pixel[1] * FEET_PER_DEGREE) return null
  return {
    label: 'Bend', icon: Spline, checked: side.bend !== 0,
    onSelect: () => store.edit(side.bend ? 'Straighten' : 'Bend', (draft) => { draft.features[feature.id] = setBend(feature, side, side.bend ? 0 : USUAL_BEND) }),
  }
}

/** A new point on the border of a polygon where the menu was opened, also where the dots in the middle of its sides are too close to show. */
function addingPoint(project: Project, ids: readonly Id[], spot: LngLat): MenuItem | null {
  const feature = ids.length === 1 ? project.features[ids[0]!] : undefined
  if (feature?.type !== 'polygon' || feature.locked || feature.unselectable || sideNear(feature, spot).away > AT_SIDE * view.get().pixel[1] * FEET_PER_DEGREE) return null
  return { label: 'Add point here', icon: Plus, onSelect: () => {
    const { feature: cut, handle } = addPointAt(feature, spot)
    store.edit('Add point', (draft) => { draft.features[feature.id] = cut })
    view.set({ handle })
  } }
}
/** Joins several lines, or several polygons, into the first one selected. */
function merging(project: Project, ids: readonly Id[]): (() => void) | null {
  const used = usedBy(project)
  const features = ids.map((id) => project.features[id])
  if (ids.length < 2 || ids.some((id) => used.has(id) || project.features[id]?.locked)) return null
  const paths = features.every(isPath)
  if (!paths && !features.every((feature) => feature?.type === 'polygon')) return null
  return () => {
    const merged = paths ? mergePaths(features as PathFeature[]) : mergePolygons(features as PolygonFeature[])
    const { id } = merged
    store.edit('Merge', (draft) => {
      draft.features[id] = merged
      replaceInResults(draft, ids.slice(1), [id])
      removeItems(draft, ids.slice(1))
    })
    select([id])
  }
}

// ---- Transit routes ----

/** Shows one direction or pattern of the selected transit route, on the map too. */
export function setScope(scope: Scope): void {
  const route = store.get().transitRoutes[view.get().selected[0]!]
  if (route) view.set({ scope, drawingId: patternsIn(route, scopeIn(route, scope))[0]!.path.featureId, handle: null })
}
/** Makes a transit route of each drawing, or adds them all to one there is. */
export function makeTransit(drawings: readonly Id[], routeId: Id | 'new'): void {
  let made: Id[] = []
  store.edit(routeId === 'new' ? 'Make transit route' : 'Add to transit route', (draft) => {
    made = drawings.flatMap((id) => (routeId === 'new' ? makeTransitRoute(draft, id) : (addPath(draft, id, routeId), routeId)) ?? [])
  })
  select([...new Set(made)])
}
/** `every` is in miles. Fails when the cross streets are needed but no server answers. */
export async function placeStops(routeId: Id, every: number | 'crossings' | 'none'): Promise<void> {
  const drawings = () => {
    const { features, transitRoutes } = store.get()
    const route = transitRoutes[routeId]
    return route ? drawingsOf(route).flatMap((id) => (isPath(features[id]) ? [{ id, path: features[id].path }] : [])) : []
  }
  const streets = every === 'none' ? [] : await Promise.all(drawings().map(({ path }) => streetsAlong(path).catch((error: unknown) => {
    // At a spacing they only give names, and a corner to move to.
    if (every === 'crossings') throw error
    return []
  })))
  const named = streets.flat()
  store.edit('Place stops', (draft) => setStops(draft, routeId, new Map(drawings().map(({ id, path }) =>
    [id, every === 'none' ? [] : stopsAlong(path, every === 'crossings' ? every : every * 5280, crossings(path, named))]))))
}
const transitMenu = (project: Project, ids: readonly Id[]): (MenuItem | false)[] => {
  const route = ids.length === 1 ? project.transitRoutes[ids[0]!] : undefined
  if (!route) return []
  const { direction, pattern } = scopeIn(route, view.get().scope)
  return [
    { label: 'Add pattern', icon: ListPlus, onSelect: () => {
      let index = 0
      store.edit('Add pattern', (draft) => { index = addPattern(draft, route.id, direction) })
      setScope({ direction, pattern: index })
    } },
    !!pattern && { label: 'Delete pattern', icon: ListX, onSelect: () => {
      store.edit('Delete pattern', (draft) => removePattern(draft, route.id, { direction, pattern }))
      setScope(WHOLE)
    } },
    { label: drawingsOf(route).length > 1 ? 'Change to lines' : 'Change to line', icon: Slash, onSelect: () => {
      let made: Id[] = []
      store.edit('Change to line', (draft) => { made = unmakeTransitRoute(draft, route.id) })
      select(made)
    } },
  ]
}

/** From points, Travel Times has what is within reach. For anything else, the jobs that people there reach. With a line, Service Levels is about what runs along it. */
const meantBy = (project: Project, kind: AnalysisKind, keys: readonly string[]): AnalysisKind => (kind === 'coverage' && keys.some((key) => isPath(project.features[key])) ? 'frequency' : kind === 'reach' && keys.length > 0 && hasRoutes(project) && !keys.every((key) => isPoint(project, key)) && keys.every((key) => isPlace(project, key)) ? 'times' : kind)
/** Adds a result about what is selected and shows it. `area` limits it, where the selection does not say. */
function analyze(listed: AnalysisKind, area: Id | null = null): void {
  const project = store.get()
  const { selected, shapes } = view.get()
  const keys = keysChosen(project, selected, shapes)
  const id = addResult(meantBy(project, listed, keys), keys, area)
  if (!id) return
  areaState.set({ setup: null })
  stopAdding()
  leaveDrawing()
  select([id])
  // The whole network may be far more than someone had in mind.
  if (!isLarge(store.get(), store.get().results[id]!)) runResult(id)
}
const ICONS: Record<AnalysisKind, LucideIcon> = { adaArea: Accessibility, paratransit: Van, microtransit: BusFront, commingling: Combine, flows: ArrowRightLeft, areaProfile: UsersRound, coverage: Repeat2, reach: Timer, equity: Scale, demand: Hexagon, routeReach: ChartNoAxesColumn, times: Timer, frequency: Repeat2, cost: CircleDollarSign, ridership: TicketCheck, stops: CircleDot }
const analysisItem = (kind: AnalysisKind) => ({ label: ANALYSES[kind].name, about: ABOUT[kind], icon: ICONS[kind], onSelect: () => { noteUse(`analysis.${kind}`); analyze(kind) } })
/** Those that make sense for all of these things. */
function analysesOf(project: Project, ids: readonly Id[]): MenuItem[] {
  const keys = keysChosen(project, ids, view.get().shapes)
  const every = (test: (project: Project, key: string) => boolean) => keys.length > 0 && keys.every((key) => test(project, key))
  const fits: Record<AnalysisKind, boolean> = { adaArea: every(isRoute), paratransit: false, microtransit: every((_, key) => project.features[key]?.type === 'polygon'), commingling: keys.length === 1 && every((_, key) => project.features[key]?.type === 'polygon'), flows: keys.length === 1 && every((_, key) => project.features[key]?.type === 'polygon'), areaProfile: every(isPlace), coverage: hasRoutes(project) && (every((_, key) => isRoute(project, key) || isPath(project.features[key])) || (keys.length === 1 && isStudyArea(project, keys[0]!))), reach: every(isPoint) || (hasRoutes(project) && every(isPlace)), equity: every(isRoute), demand: every(isPlace), routeReach: false, times: false, frequency: false, cost: every(isRoute), ridership: every(isRoute), stops: every(isRoute) || every(isStop) }
  const area = project.features[activeArea(project) ?? '']
  // The last study area used says where only when its name is on the choice.
  const within = area && !keys.includes(area.id) ? (kind: AnalysisKind): MenuItem => ({ ...analysisItem(kind), label: `${ANALYSES[kind].name} in ${area.name}`, onSelect: () => { noteUse(`analysis.${kind}`); analyze(kind, area.id) } }) : null
  return HEADINGS.flatMap(({ kinds }) => kinds.filter((kind) => fits[kind]).flatMap((kind): MenuItem[] => {
    if (within && kind === 'coverage' && every(isRoute)) return [analysisItem(kind), within(kind)]
    return [analysisItem(kind)]
  }))
}
/** Goes back to the last result of this kind, unless something else is selected. A new one runs at once about what is selected, or about the
    last study area and the whole network. One that would have to guess asks first. */
function analyzeFromMenu(kind: AnalysisKind): void {
  noteUse(`analysis.${kind}`)
  const project = store.get()
  const { selected, shapes } = view.get()
  const keys = keysChosen(project, selected, shapes)
  const open = resultToReopen(project, kind, keys, (id) => results.get().kept.has(id))
  view.set({ settingsOpen: false, linkOpen: false, menu: null })
  if (open) return reopen(open)
  const meant = meantBy(project, kind, keys)
  if (!needsSetup(project, meant, keys)) return analyze(meant, activeArea(project) ?? null)
  setUp(meant)
}
function setUp(kind: SetUp): void {
  stopAdding()
  leaveDrawing()
  areaState.set({ setup: kind })
}
/** Selects a result, and shows it on the map as a new one would be. */
function reopen(id: Id): void {
  stopAdding()
  leaveDrawing()
  areaState.set({ setup: null })
  const project = store.get()
  if (isDrawn(project.results[id]!) && resultHidden(project, project.results[id]!)) store.edit('Show', (draft) => showResult(draft, id))
  select([id])
}
/** One more like the one that is open: about the same, or for those that ask first, whatever is chosen. */
export function analyzeAgain(id: Id): void {
  const project = store.get()
  const result = project.results[id]!
  const { kind } = result
  noteUse(`analysis.${kind}`)
  if (needsSetup(project, kind, [])) return setUp(kind)
  const made = addResult(kind, [], null, (inputs) => {
    for (const name of ['areaId', 'around', 'within', 'buffers', 'separate']) delete (inputs as Record<string, unknown>)[name]
    Object.assign(inputs, structuredClone(sameAbout(result)))
  })
  if (!made) return
  select([made])
  if (!isLarge(store.get(), store.get().results[made]!)) runResult(made)
}
/** One that the project has nothing for cannot be chosen. */
const analysisNow = (project: Project, kind: AnalysisKind) => ({ ...analysisItem(kind), onSelect: () => analyzeFromMenu(kind), disabled: !ANALYSES[kind].start(project, []) })
export const analyzeMenu = (project: Project): MenuItem[] =>
  HEADINGS.flatMap(({ heading, kinds }): MenuItem[] => [{ heading }, ...kinds.map((kind) => analysisNow(project, kind))])
/** The same for Search, each with the heading it is under. */
export const analysesNow = (project: Project) =>
  HEADINGS.flatMap(({ heading, kinds }) => kinds.map((kind) => ({ id: `analysis.${kind}`, heading, needs: NEEDS[kind], ...analysisNow(project, kind) })))

/** For the parts of a layer that are chosen: transit routes of a feed, or places from OpenStreetMap. */
function partItems(project: Project, ids: readonly Id[]): { edit: MenuItem | false; show: MenuItem | false } {
  const none = { edit: false, show: false } as const
  const layer = ids.length === 1 ? project.layers[ids[0]!] : undefined
  const { shapes } = view.get()
  if (!layer || !shapes.length) return none
  const showing = (what: string, isHidden: boolean, onSelect: () => void): MenuItem => ({ label: `${isHidden ? 'Show' : 'Hide'} ${what}`, icon: isHidden ? Eye : EyeOff, onSelect })
  if (!isFeed(layer)) {
    const chosen = new Set(shapes)
    const names = (namedPlaces(layer) ?? []).filter((place) => place.shapes.some((shape) => chosen.has(shape))).map(({ name }) => name)
    if (!names.length || !isShapes(layer)) return none
    const isHidden = names.every((name) => layer.source.hiddenPlaces?.includes(name))
    return { edit: false, show: showing(names.length > 1 ? 'items' : 'item', isHidden, () => togglePlaces(layer.id, names, !isHidden)) }
  }
  const feed = openedFeed(layer)
  const routes = feed ? shapes.flatMap((shape) => { const thing = thingAt(feed, shape); return thing?.kind === 'route' ? [thing.route.id] : [] }) : []
  if (!routes.length) return none
  const isHidden = routes.every((id) => layer.source.hiddenRouteIds?.includes(id))
  return {
    edit: routes.length === 1 && { label: 'Edit a copy', icon: PencilLine, onSelect: () => void copyFeedRoute(layer.id, routes[0]!) },
    show: showing(routes.length > 1 ? 'transit routes' : 'transit route', isHidden, () => toggleFeedRoutes(layer.id, routes, !isHidden)),
  }
}

const canRefresh = ({ layers }: Project, id: Id) => { const layer = layers[id]; return isShapes(layer) && !!layer.source.from }
function underneath(project: Project): MenuItem | null {
  const choices = view.get().under.flatMap((hit): MenuItem[] => {
    const { id, shape } = hit
    const item = itemOf(project, id)
    if (!item || item.unselectable) return []
    const feed = isFeed(project.layers[id]) && openedFeed(project.layers[id])
    const thing = feed && shape !== undefined ? thingAt(feed, shape) : null
    const label = thing ? thing.kind === 'route' ? nameOf(thing.route) : thing.stop.name : nameOf(item) + (project.layers[id] && shape !== undefined ? ' #' + (shape + 1) : '')
    return [{
      label,
      preview: (active) => {
        if (active || view.get().hoverHit === hit) view.set({ hoverHit: active ? hit : null })
      },
      onSelect: () => select([id], shape !== undefined && (project.layers[id] || (project.results[id] && hasRows(project.results[id]))) ? [shape] : []),
    }]
  })
  return choices.length > 1 ? { label: 'Select underneath', icon: Layers, choices } : null
}

const legendItem = (project: Project, ids: readonly Id[]): MenuItem | false =>
  canOpenLegends(ids, project) && { label: 'Open legend', icon: ListTree, onSelect: () => openLegends(ids) }

type Choice = MenuItem | false | null
/** Groups with a line between them, without what does not apply. */
const grouped = (groups: Choice[][]): MenuItem[] => groups.map((group) => group.filter((item) => !!item)).filter((group) => group.length).flatMap((group, i) => (i ? ['line' as const, ...group] : group))
/** One alone needs no menu of its own. */
const together = (label: string, icon: LucideIcon, choices: Choice[]): MenuItem | false => {
  const all = choices.filter((item) => !!item)
  return all.length > 1 ? { label, icon, choices: all } : all[0] ?? false
}

/** `extras` is null for the right-click menu, which leaves out what the ⋯ menu of the details has besides. */
function menuFor(ids: readonly Id[], spot: LngLat | null, extras: MenuItem[] | null): MenuItem[] {
  const project = store.get()
  const split = spot && splitting(project, ids, spot)
  const removePoint = spot && pointRemoval(project)
  const splitItem = !!split && { label: 'Split here', icon: Scissors, onSelect: split }
  if (removePoint) return grouped([[underneath(project), splitItem], [{ label: 'Delete point', icon: Trash2, shortcut: 'Del', danger: true, onSelect: removePoint }]])
  const whole = groupOf(project, ids)
  const named = ids.length === 1 ? ids[0]! : whole
  const { hidden } = visibility(project, onMap(project, ids))
  const copyable = ids.every((id) => canCopy(project, id))
  const analyses = analysesOf(project, ids)
  const merge = merging(project, ids)
  const layer = ids.length === 1 ? project.layers[ids[0]!] : undefined
  // With one of its shapes chosen, it has to be clear that these are about the layer.
  const what = layer && view.get().shapes.length ? ' layer' : ''
  const { edit, show } = partItems(project, ids)
  return grouped([
    [
      { label: 'Zoom to', icon: Maximize, onSelect: () => mapCommands.send({ do: 'fit', ids }) },
      spot && underneath(project),
      show,
      onMap(project, ids).length > 0 && !(show && !extras) && { label: `${hidden ? 'Show' : 'Hide'}${what}`, icon: hidden ? Eye : EyeOff, shortcut: 'H', onSelect: () => toggleHidden(ids) },
      legendItem(project, ids),
    ],
    [
      !!named && { label: `Rename${what}`, icon: Pencil, shortcut: 'F2', onSelect: () => startRename(named) },
      copyable && { label: `Duplicate${what}`, icon: Copy, shortcut: 'Ctrl+D', onSelect: () => duplicate(ids) },
      edit,
      together('Edit path', Waypoints, [spot && following(project, ids, spot), spot && addingPoint(project, ids, spot), spot && bending(project, ids, spot), splitItem, !!merge && { label: 'Merge', icon: Combine, onSelect: merge }, ...transitMenu(project, ids)]),
    ],
    extras ? [
      duplicateToArea(project, ids),
      !whole && !ids.some((id) => isStudyArea(project, id)) && groupable(project, ids) && { label: 'Group', icon: Group, onSelect: () => makeGroup(ids) },
      !!whole && { label: 'Ungroup', icon: Ungroup, onSelect: () => store.edit('Ungroup', (draft) => ungroup(draft, whole)) },
      !!layer && canRefresh(project, layer.id) && !layer.locked && { label: `Refresh${what}`, icon: RefreshCw, onSelect: () => void refreshPlaces(layer.id) },
      ...extras,
    ] : [],
    [
      analyses.length > 0 && { label: 'Analyze', icon: ChartColumn, choices: analyses },
      { label: `Delete${what}`, icon: Trash2, disabled: !canRemove(project, ids), shortcut: view.get().handle ? undefined : 'Del', danger: true, onSelect: () => deleteItems(ids) },
    ],
  ])
}
/** For a right-click. `spot` is where on the map it was, if it was. On a point of a drawing it is only about that point. */
export const itemMenu = (ids: readonly Id[], spot: LngLat | null = null): MenuItem[] => menuFor(ids, spot, null)
/** For the details, which have room for what is needed less often. */
export const detailsMenu = (ids: readonly Id[], extras: MenuItem[] = []): MenuItem[] => menuFor(ids, null, extras)

function duplicateToArea(project: Project, ids: readonly Id[]): MenuItem | false {
  const source = ids.length === 1 && project.results[ids[0]!]
  const from = source && parentArea(project, source)
  if (!source || !from) return false
  const choices = studyAreas(project).filter((area) => area.id !== from).map((area): MenuItem => ({
    label: area.name,
    onSelect: () => {
      let copy = ''
      store.edit('Duplicate to study area', (draft) => {
        copy = duplicateItems(draft, [source.id], [0, 0])[0]!
        const result = draft.results[copy]!
        moveToArea(result, area.id)
        result.name = newName(draft, result, copy)
        delete result.locked
      })
      select([copy])
    },
  }))
  return choices.length > 0 && { label: 'Duplicate to study area', icon: Copy, choices }
}

/** For a stretch of street around a point: nobody can walk along a closed one. It can still be crossed. A street has many. */
export function streetMenu({ id, name, closed }: Street): MenuItem[] {
  const label = `${closed ? 'Open' : 'Close'} ${name ? `stretch of ${name}` : 'this stretch'}`
  return [{
    label, icon: closed ? RotateCcw : Ban,
    onSelect: () => store.edit(closed ? 'Open street' : 'Close street', ({ study: { walking } }) => {
      walking.closedStreets = closed ? walking.closedStreets.filter((one) => one !== id) : [...walking.closedStreets, id]
    }),
  }]
}
