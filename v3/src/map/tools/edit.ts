// The Select tool: choosing, hovering, moving what is selected, reshaping one drawing, and selecting with a box.
import type { Map as LibreMap, Point } from 'maplibre-gl'
import type { Geometry } from 'geojson'
import { geometryHits, lineHits, normRect, pointInRect, polygonHits, type XY } from '../../engines/boxHits.ts'
import { placeInside } from '../../engines/areas.ts'
import { itemOf } from '../../project/items.ts'
import { chooseAt } from '../../corridors.ts'
import type { MapHit } from '../../project/mapInteraction.ts'
import { bendsFor, cutMiddle, editable, handlesOf, insertHandle, middlesOf, movedBy, moveHandle, setBend, sideNear, USUAL_BEND, type Handle, type Middle, type Shape, type Side } from '../../project/shape.ts'
import type { ProjectStore } from '../../project/store.ts'
import { drawingAt, linkStops } from '../../project/transit.ts'
import { hasOwnAreas, nextReaching, reachingTo } from '../../project/travelshed.ts'
import type { Feature, Id, LngLat, PolygonFeature } from '../../project/types.ts'
import { stopShown } from '../../feeds.ts'
import { askTrip, hasTrips } from '../../tripTo.ts'
import { select, toggled, view } from '../../view.ts'
import { hasRows, isFilled } from '../../analyses/looks.ts'
import { pickShapes, shapesShown } from '../layerShapes.ts'
import { deeper, nextOf, pick, pickRow, pickStreet } from '../pick.ts'
import { onPress, type Drag, type Press } from '../press.ts'
import { draw, type Drawn, type Scene } from '../scene.ts'
import { snap, stretchAt } from '../snap.ts'
import { textFrame } from './textFrame.ts'

const COARSE = matchMedia('(pointer: coarse)').matches
const REACH = COARSE ? 14 : 5
const HANDLE_REACH = COARSE ? 18 : 8
const SNAP = 10
/** Handles closer together than this cannot be told apart. */
const CROWDED = 11
const EDGE = 48
/** A polygon narrower than this on the screen has no handle to move it by. */
const SMALL = 48
const MOVE_REACH = COARSE ? 20 : 12
/** A middle this close to an end of its side is left out. */
const ROOM = 18
/** How near a bend has to come to a neat one to take it. */
const NEAT = 5

export interface MapTools {
  map: LibreMap
  store: ProjectStore
  scene: () => Scene
  send: (name: 'draft' | 'handles', items: readonly Drawn[]) => void
  /** What was last chosen alone on the map, by id. */
  clicked: string
}
export const xy = (map: LibreMap) => (at: LngLat): XY => {
  const { x, y } = map.project(at)
  return [x, y]
}
/** Snaps to what is drawn, except for these. */
export function snapped({ map, store, scene }: MapTools, { point, lngLat, alt }: Pick<Press, 'point' | 'lngLat' | 'alt'>, except: readonly Id[] = []): LngLat {
  const free: LngLat = [lngLat.lng, lngLat.lat]
  if (alt) return free
  // Only things drawn near the pointer are worth measuring.
  const { features, transitRoutes } = store.get()
  const near = pick(map, point, SNAP).flatMap((id) => transitRoutes[id]?.directions.flatMap(({ patterns }) => patterns.map(({ path }) => path.featureId)) ?? [id])
  const found = [...new Set(near)].filter((id) => !except.includes(id) && (features[id]?.type === 'point' || scene().of.has(id) || features[id]?.type !== 'text')).flatMap((id) => features[id] ?? [])
  return snap([point.x, point.y], found, xy(map), SNAP)?.at ?? free
}

export function editTool(tools: MapTools): () => void {
  const { map, store, send } = tools
  const isActive = () => view.get().tool === 'select' && !view.get().presenting
  const project = xy(map)
  let handles: { handle: Handle; at: LngLat }[] = []
  let middles: Middle[] = []
  let ghost: LngLat | null = null
  /** Where the polygon that is selected can be taken hold of to move all of it. */
  let mover: LngLat | null = null
  let busy = false
  const label = textFrame(tools, HANDLE_REACH)
  const choose = (ids: readonly Id[]) => {
    tools.clicked = ids.length === 1 ? ids[0]! : ''
    select(ids)
  }

  // ---- Handles ----

  const selectable = (id: Id) => !itemOf(store.get(), id)?.unselectable
  const atPoint = (point: Point) => pick(map, point, REACH).filter(selectable)
  const layersAt = (point: Point) => pickShapes(map, point, REACH).filter(({ id }) => selectable(id))
  const shape = () => {
    const feature = isActive() ? editable(store.get(), view.get().selected, view.get().drawingId) : null
    return feature && !feature.locked && !feature.unselectable && tools.scene().of.has(view.get().selected[0]!) ? feature : null
  }
  const drawHandles = () => {
    const feature = shape()
    const active = view.get().handle
    handles = []
    middles = []
    mover = feature?.type === 'polygon' ? moverOf(feature) : null
    if (feature) {
      const { clientWidth, clientHeight } = map.getContainer()
      const all = handlesOf(feature)
      const taken: XY[] = []
      let [inView, crowded] = [0, 0]
      for (const [i, one] of all.entries()) {
        const [x, y] = project(one.at)
        const isEnd = feature.type !== 'polygon' && (i === 0 || i === all.length - 1)
        const isClose = taken.some(([px, py]) => Math.abs(px - x) < CROWDED && Math.abs(py - y) < CROWDED)
        if (x >= 0 && y >= 0 && x <= clientWidth && y <= clientHeight) {
          inView++
          if (isClose) crowded++
        }
        if (isClose && !isEnd && !sameHandle(one.handle, active)) continue
        taken.push([x, y])
        if (taken.length > 8) taken.shift()
        handles.push(one)
      }
      // Where most are too close, the rest would only hide the shape.
      if (crowded <= inView / 2) {
        middles = middlesOf(feature).filter(({ at, path }) => {
          const [x, y] = project(at)
          return x >= 0 && y >= 0 && x <= clientWidth && y <= clientHeight && [path[0]!, path.at(-1)!].every((end) => { const [px, py] = project(end); return Math.hypot(px - x, py - y) >= ROOM })
        })
      } else handles = handles.filter(({ handle, at }) => sameHandle(handle, active) || (feature.type !== 'polygon' && (at === all[0]!.at || at === all.at(-1)!.at)))
    }
    send('handles', [
      ...(mover ? [mark('move', mover, 'move')] : []),
      ...middles.map(({ part, ring, leg, at }) => mark(`middle.${part}.${ring}.${leg}`, at, 'middle')),
      ...handles.map(({ handle, at }) => mark(`${handle.part}.${handle.ring}.${handle.index}`, at, sameHandle(handle, active) ? 'active' : 'handle')),
      ...(ghost ? [mark('ghost', ghost, 'ghost')] : []),
    ])
  }
  /** Not on a polygon so small that it would hide it. */
  const moverOf = (feature: PolygonFeature): LngLat | null => {
    const points = feature.parts.flat(2).map(project)
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
    const wide = Math.min(xs.reduce((a, b) => Math.max(a, b), -Infinity) - xs.reduce((a, b) => Math.min(a, b), Infinity), ys.reduce((a, b) => Math.max(a, b), -Infinity) - ys.reduce((a, b) => Math.min(a, b), Infinity))
    return wide < SMALL ? null : placeInside(feature.parts)
  }
  /** Not under a stop, a point or a handle there. */
  const isAtMover = (point: Point) => {
    if (!mover || handleAt(point)) return false
    const [x, y] = project(mover)
    const top = atPoint(point)[0]
    return Math.hypot(x - point.x, y - point.y) <= MOVE_REACH && !(top && 'at' in (store.get().features[top] ?? {}))
  }
  const nearestOf = <T extends { at: LngLat }>(all: readonly T[], { x, y }: Point): T | null => {
    let best: T | null = null
    let nearest = HANDLE_REACH
    for (const one of all) {
      const [px, py] = project(one.at)
      const away = Math.hypot(px - x, py - y)
      if (away <= nearest) [best, nearest] = [one, away]
    }
    return best
  }
  const handleAt = (point: Point) => nearestOf(handles, point)
  /** Not under a stop or a point, which would be hard to choose there. */
  const middleAt = (point: Point) => {
    const top = atPoint(point)[0]
    return top && 'at' in (store.get().features[top] ?? {}) ? null : nearestOf(middles, point)
  }
  /** A walk link joins two places, and stays straight. */
  const canBend = (feature: Shape) => !('walkLink' in feature && feature.walkLink)
  /** Where on the selected drawing a new point would go. */
  const pullAt = ({ x, y }: Point) => {
    const feature = shape()
    if (!feature || handleAt({ x, y } as Point)) return null
    // The border of a polygon gets a point only from the dots in the middle of its sides, so that a drag beside them does not change it.
    if (feature.type === 'polygon' && !middleAt({ x, y } as Point)) return null
    const paths = feature.type === 'polygon' ? feature.parts.flatMap((rings, part) => rings.map((path, ring) => ({ part, ring, path }))) : [{ part: 0, ring: 0, path: feature.path }]
    let best: { part: number; ring: number; segIndex: number; at: LngLat; away: number } | null = null
    for (const { part, ring, path } of paths) {
      const found = stretchAt([x, y], path, project, REACH + 1)
      if (found && found.away < (best?.away ?? Infinity)) best = { part, ring, ...found }
    }
    return best
  }

  // ---- Dragging ----

  const gesture = (label: string, move: (now: Press) => void, finish = () => {}): Drag => {
    let begun = false
    return {
      move(now) {
        if (!begun) {
          store.beginGesture(label)
          busy = begun = true
          ghost = null
        }
        move(now)
      },
      end() {
        finish()
        store.endGesture()
        busy = false
      },
      cancel() {
        store.cancelGesture()
        busy = false
      },
    }
  }
  const dragHandle = (start: Shape, handle: Handle, prepare: (at: LngLat) => { feature: Shape; handle: Handle } = () => ({ feature: start, handle })): Drag => {
    let from: { feature: Shape; handle: Handle } | null = null
    return gesture('Move point', (now) => {
      const at = snapped(tools, now, [start.id, ...view.get().selected])
      from ??= prepare(at)
      const { feature, handle: held } = from
      store.edit('Move point', (draft) => { draft.features[start.id] = moveHandle(feature, held, at) })
      view.set({ handle: held })
    })
  }
  /** Only an outline moves along, so that no analysis starts before the polygon is where it should be. */
  const dragPolygon = (start: PolygonFeature, from: LngLat, grabbed: Point): Drag => {
    const [x, y] = project(from)
    let moved: PolygonFeature | null = null
    const clear = () => { send('draft', []); busy = false }
    return {
      move({ point }) {
        const to = map.unproject([x + point.x - grabbed.x, y + point.y - grabbed.y] as [number, number])
        busy = true
        moved = movedBy(start, from, [to.lng, to.lat])
        send('draft', moved.parts.flatMap((rings, i) => [draw(`area${i}`, '', { type: 'Polygon', coordinates: rings }, { kind: 'area' }), ...rings.map((ring, j) => draw(`line${i}.${j}`, '', { type: 'LineString', coordinates: ring }, { kind: 'line' }))]))
      },
      end() {
        clear()
        if (moved) store.edit('Move polygon', (draft) => { draft.features[start.id] = moved! })
      },
      cancel: clear,
    }
  }
  const dragBend = (start: Shape, side: Side): Drag => gesture('Bend', ({ lngLat, alt }) => {
    const { bend, neat } = bendsFor(start, side, [lngLat.lng, lngLat.lat])
    const { path } = middlesOf(start).find(({ part, ring, leg }) => part === side.part && ring === side.ring && leg === side.leg) ?? { path: [] }
    const [[ax, ay], [bx, by]] = [project(path[0]!), project(path.at(-1)!)]
    const awayOf = (one: number) => (Math.abs(one - bend) * Math.hypot(bx - ax, by - ay)) / 2
    const near = alt ? undefined : neat.filter((one) => awayOf(one) <= NEAT).sort((a, b) => awayOf(a) - awayOf(b))[0]
    store.edit('Bend', (draft) => { draft.features[start.id] = setBend(start, side, near ?? bend) })
  })
  const dragPoints = (ids: readonly Id[], grabbed: Id, press: Press): Drag => {
    const { features } = store.get()
    const start = (features[grabbed] as Feature & { at: LngLat }).at
    const [px, py] = project(start)
    return gesture('Move', (now) => {
      // Keeps the spot that was grabbed under the pointer.
      const point = now.point.sub(press.point)
      const at = { point: point.add({ x: px, y: py } as Point), alt: now.alt || ids.length > 1 }
      const to = snapped(tools, { ...at, lngLat: map.unproject(at.point) }, ids)
      store.edit('Move', (draft) => {
        for (const id of ids) {
          const [feature, before] = [draft.features[id], features[id]]
          if (feature && 'at' in feature && before && 'at' in before) feature.at = [before.at[0] + to[0] - start[0], before.at[1] + to[1] - start[1]]
        }
      })
    }, () => store.edit('Move', (draft) => linkStops(draft, ids)))
  }
  const box = document.createElement('div')
  box.className = 'map-box'
  let rect = normRect(0, 0, 0, 0)
  /** Those of the one selected result or layer that are in the box. An area is, once its middle is. */
  const unitsIn = (): number[] | null => {
    const { selected: [id, ...others] } = view.get()
    if (!id || others.length) return null
    const result = store.get().results[id]
    const isHit = (geometry: Geometry | null) => !!geometry && geometryHits(geometry, project, rect)
    if (result) return hasRows(result) ? tools.scene().results.flatMap(({ properties: { owner, shape: at }, geometry }) => (owner === id && isHit(geometry) ? [at as number] : [])) : null
    const layer = store.get().layers[id]
    return layer ? shapesShown(layer, store.get(), view.get().network).flatMap(({ shape: at, geometry }) => (isHit(geometry) ? [at] : [])) : null
  }
  const dragBox = ({ point, shift }: Press): Drag => ({
    move: ({ point: now }) => {
      busy = true
      rect = normRect(point.x, point.y, now.x, now.y)
      const { minX, minY, maxX, maxY } = rect
      if (!box.isConnected) map.getContainer().append(box)
      box.style.cssText = `left:${minX}px;top:${minY}px;width:${maxX - minX}px;height:${maxY - minY}px`
    },
    end() {
      box.remove()
      busy = false
      const units = unitsIn()
      const { selected, shapes } = view.get()
      if (units) return select(selected, shift ? [...new Set([...shapes, ...units])] : units)
      const hits = [...tools.scene().of].filter(([, items]) => items.some(({ geometry }) => {
        switch (geometry.type) {
          case 'Point': return pointInRect(project(geometry.coordinates as LngLat), rect)
          case 'LineString': return lineHits(geometry.coordinates.map((at) => project(at as LngLat)), rect, 'touch')
          // Only whole polygons, or a box inside the study area would always take it too.
          case 'MultiPolygon': return geometry.coordinates.every((rings) => polygonHits(rings.map((ring) => ring.map((at) => project(at as LngLat))), rect, 'within'))
          default: return false
        }
      })).map(([id]) => id).filter(selectable)
      choose([...new Set([...(shift ? selected : []), ...hits])])
    },
    cancel() {
      box.remove()
      busy = false
    },
  })

  const stopPress = onPress(map, (press) => {
    if (!isActive()) return null
    if (press.shift || view.get().boxing) return dragBox(press)
    const grip = label.gripAt(press.point)
    if (grip) return gesture('Resize text', label.pull(grip, press))
    const feature = shape()
    const held = handleAt(press.point)
    if (feature && held) return dragHandle(feature, held.handle)
    if (feature?.type === 'polygon' && mover && isAtMover(press.point)) return dragPolygon(feature, mover, press.point)
    const { selected } = view.get()
    const { features } = store.get()
    const top = atPoint(press.point)[0]
    if (top && selected.includes(top) && features[top] && 'at' in features[top]) return dragPoints(selected.filter((id) => features[id] && 'at' in features[id]), top, press)
    const pull = pullAt(press.point)
    const middle = middleAt(press.point)
    if (feature && (pull || middle)) {
      const side = middle ?? sideNear(feature, pull!.at)
      if (canBend(feature) && (press.ctrl || side.bend)) return dragBend(feature, side)
    }
    if (feature && pull) return dragHandle(feature, { part: 0, ring: 0, index: 0 }, (at) => insertHandle(feature, pull, at))
    return null
  })

  // ---- Clicking, right-clicking, hovering ----

  let last = { x: -100, y: -100, at: map.getCenter(), time: 0 }
  /** Inside the area around the selected points, which belongs to them. */
  const isNear = (at: Point) => map.queryRenderedFeatures(at, { layers: ['near-area'] }).length > 0
  /** Not the area of a result, which is under everything else. */
  const isDrawing = (id: Id) => !store.get().results[id]
  /** The row of a result's table that is under the pointer. */
  const rowAt = (id: Id | null | undefined, at: Point) => {
    const result = id ? store.get().results[id] : undefined
    if (hasOwnAreas(result)) {
      const { selected, shapes } = view.get()
      const { lng, lat } = map.unproject(at)
      return nextReaching(reachingTo(result, [lng, lat], (place) => stopShown(store.get(), place)?.at ?? null), selected[0] === id ? shapes : [])
    }
    return result && hasRows(result) ? pickRow(map, at, REACH, result.id) : null
  }
  map.on('click', ({ point, lngLat, originalEvent }) => {
    if (!isActive()) return
    const held = handleAt(point)
    if (held && !originalEvent.shiftKey) return view.set({ handle: held.handle })
    const [feature, middle] = [shape(), originalEvent.shiftKey ? null : middleAt(point)]
    if (feature && middle) {
      if (!originalEvent.ctrlKey && !originalEvent.metaKey) {
        const { feature: cut, handle } = cutMiddle(feature, middle)
        store.edit('Add point', (draft) => { draft.features[feature.id] = cut })
        return view.set({ handle })
      }
      if (canBend(feature)) return store.edit(middle.bend ? 'Straighten' : 'Bend', (draft) => { draft.features[feature.id] = setBend(feature, middle, middle.bend ? 0 : USUAL_BEND) })
    }
    if (label.gripAt(point)) return
    const again = originalEvent.detail === 1 && Math.hypot(point.x - last.x, point.y - last.y) < 4
    last = { x: point.x, y: point.y, at: lngLat, time: performance.now() }
    const found = atPoint(point)
    const { selected, shapes } = view.get()
    const more = originalEvent.shiftKey || originalEvent.ctrlKey || originalEvent.metaKey
    const under = found.length ? null : layersAt(point)[0]
    if (under) {
      const { id, shape } = under
      const isSelected = selected.length === 1 && selected[0] === id
      if (!more) return select([id], deeper(isSelected, shapes, shape))
      return select([id], !isSelected ? [shape] : shapes.includes(shape) ? shapes.filter((one) => one !== shape) : [...shapes, shape])
    }
    if (more) {
      const row = selected.length === 1 && selected[0] === found[0] ? rowAt(found[0], point) : null
      if (row !== null) return select(selected, shapes.includes(row) ? shapes.filter((one) => one !== row) : [...shapes, row])
      if (found[0]) choose(toggled([found[0]]))
      return
    }
    if (!found.some(isDrawing) && isNear(point)) return
    const only = selected.length === 1 ? selected[0] : undefined
    // An ADA service area says which transit routes make the part that is clicked.
    if (only && !again && store.get().results[only]?.kind === 'adaArea' && found.includes(only) && found.every((one) => !isDrawing(one) && isFilled(store.get().results[one]!))) return chooseAt(only, [lngLat.lng, lngLat.lat])
    // Its units are chosen one by one, also where another result lies over it. What is under it is in Select underneath.
    const isWithin = !!only && rowAt(only, point) !== null && (again || found.every((one) => !isDrawing(one) && isFilled(store.get().results[one]!)))
    const id = isWithin ? only : nextOf(found, only, again)
    const row = rowAt(id, point)
    if (row === null) choose(id ? [id] : [])
    else select([id!], deeper(id === only, shapes, row))
    // A Travelshed that was already open says how to get to the spot.
    const result = id && id === only ? store.get().results[id] : undefined
    if (hasTrips(result)) void askTrip(store.get(), result, [lngLat.lng, lngLat.lat], view.get().shapes)
    if (row !== null) return
    const route = id && store.get().transitRoutes[id]
    if (route) view.set({ drawingId: drawingAt(store.get(), route, [lngLat.lng, lngLat.lat]) })
  })
  let turned = false
  map.on('mousedown', () => { turned = false })
  for (const start of ['rotatestart', 'pitchstart'] as const) map.on(start, () => { turned = true })
  map.on('contextmenu', ({ point, lngLat, originalEvent }) => {
    originalEvent.preventDefault()
    // The right button was held to turn the map.
    if (!isActive() || turned) return
    const held = handleAt(point)
    const found = atPoint(point)
    const layers = layersAt(point)
    const stack: MapHit[] = [...found.map((id) => {
      const result = store.get().results[id]
      const shape = result && result.kind !== 'adaArea' ? pickRow(map, point, REACH, id) : null
      return shape == null ? { id } : { id, shape }
    }), ...layers]
    // Streets lie over an area drawn around them.
    const street = held || found.some((id) => isDrawing(id) && store.get().features[id]?.type !== 'polygon') ? null : pickStreet(map, point, REACH)
    if (street) return view.set({ handle: null, street, under: stack, menu: { x: originalEvent.clientX, y: originalEvent.clientY } })
    const under = held || found.length ? null : layers[0]
    if (under) {
      if (view.get().selected[0] !== under.id || !view.get().shapes.includes(under.shape)) select([under.id], [under.shape])
    } else if (!held && (found.some(isDrawing) || !isNear(point)) && !found.some((id) => view.get().selected.includes(id))) choose(found.slice(0, 1))
    if (held || found.length || under) view.set({ handle: held?.handle ?? null, street: null, under: stack, spot: [lngLat.lng, lngLat.lat], menu: { x: originalEvent.clientX, y: originalEvent.clientY } })
  })

  let frame = 0
  let hovered: Id | null = null
  let onMap: MapHit | null = null
  const canvas = map.getCanvasContainer()
  const point = (next: { hover: Id | null; ghost: LngLat | null; cursor: string; pointed?: MapHit | null }) => {
    canvas.style.cursor = next.cursor
    const { pointed = null } = next
    const now = view.get().pointed
    // A row of a list is told before the map hears that the pointer has left.
    if ((pointed || now === onMap) && (pointed?.id !== now?.id || pointed?.shape !== now?.shape)) view.set({ pointed: (onMap = pointed) })
    // A list row under the pointer is told before the map hears that the pointer has left.
    if (next.hover || view.get().hover === hovered) view.set({ hover: next.hover })
    hovered = next.hover
    if (String(next.ghost) === String(ghost)) return
    ghost = next.ghost
    drawHandles()
  }
  map.on('mousemove', ({ point: at, originalEvent }) => {
    cancelAnimationFrame(frame)
    if (originalEvent.buttons || busy || !isActive()) return
    frame = requestAnimationFrame(() => {
      const grip = originalEvent.shiftKey ? null : label.gripAt(at)
      if (grip) return point({ hover: null, ghost: null, cursor: label.cursorOf(grip) })
      const held = handleAt(at)
      const top = held ? null : atPoint(at)[0] ?? null
      const isMovable = top !== null && view.get().selected.includes(top) && 'at' in (store.get().features[top] ?? {})
      const isMover = !originalEvent.shiftKey && !view.get().boxing && isAtMover(at)
      const pull = held || isMovable || isMover || originalEvent.shiftKey ? null : middleAt(at) ?? pullAt(at)
      const arrow = top && store.get().results[top]?.kind === 'flows' ? rowAt(top, at) : null
      point({ hover: top, pointed: arrow === null ? null : { id: top!, shape: arrow }, ghost: view.get().boxing ? null : pull?.at ?? null, cursor: view.get().boxing ? 'crosshair' : held || isMovable || isMover || pull ? 'move' : 'default' })
    })
  })
  map.on('mouseout', () => {
    cancelAnimationFrame(frame)
    if (!busy && isActive()) point({ hover: null, ghost: null, cursor: 'default' })
  })

  // If the details or the table open over what was just clicked, glide until it shows.
  const reveal = () => {
    if (performance.now() - last.time > 400) return
    const { covered } = view.get()
    const [x, y] = project([last.at.lng, last.at.lat])
    const { clientWidth, clientHeight } = map.getContainer()
    const [dx, dy] = [Math.max(0, x - (clientWidth - covered.right - EDGE)), Math.max(0, y - (clientHeight - covered.bottom - EDGE))]
    if (!dx && !dy) return
    last.time = 0
    map.panBy([dx, dy], { duration: 250 })
  }

  let before = view.get()
  map.on('moveend', drawHandles)
  map.on('move', label.show)
  const stops = [
    stopPress,
    store.subscribe(drawHandles),
    store.subscribe(label.show),
    view.subscribe(label.show),
    view.subscribe(() => {
      const now = view.get()
      const [was] = [before, (before = now)]
      if (now.covered !== was.covered && (now.covered.right || now.covered.bottom)) reveal()
      if (now.tool !== was.tool && !isActive()) ghost = null
      if (now.network !== was.network || now.selected !== was.selected || now.presenting !== was.presenting || now.tool !== was.tool || now.handle !== was.handle || now.drawingId !== was.drawingId) drawHandles()
    }),
  ]
  drawHandles()
  label.show()
  return () => { for (const stop of stops) stop() }
}

const sameHandle = (a: Handle, b: Handle | null) => b !== null && a.index === b.index && a.part === b.part && a.ring === b.ring
const mark = (key: string, at: LngLat, kind: string): Drawn => draw(key, key, { type: 'Point', coordinates: at }, { kind })
