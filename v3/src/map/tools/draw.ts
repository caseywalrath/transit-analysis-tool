// The drawing tools. Nothing enters the project until a drawing is finished, so finishing is one undo step.
import type { Map as LibreMap, MapMouseEvent } from 'maplibre-gl'
import { wayBetween } from '../../data/streetRouting.ts'
import { areaSqMi } from '../../engines/areas.ts'
import { lengthMi } from '../../engines/paths.ts'
import { miles } from '../../format.ts'
import { addFeature, nextName } from '../../project/add.ts'
import { waitingIn } from '../../project/pendingLegs.ts'
import { fillLeg, joinLegs, legsOf } from '../../project/shape.ts'
import { linkStops, makeTransitRoute } from '../../project/transit.ts'
import type { Id, LngLat, RouteFeature } from '../../project/types.ts'
import { readValue, writeValue } from '../../storage.ts'
import { streets } from '../../streets.ts'
import { mapCommands, select, view, type Drawing, type Tool } from '../../view.ts'
import { draw, type Drawn } from '../scene.ts'
import { snapped, xy, type MapTools } from './edit.ts'

const CLOSE_REACH = 10
/** How long the pointer rests before the next leg is previewed along streets. */
const REST_MS = 450

interface Draft {
  tool: Drawing['tool']
  points: LngLat[]
  /** For Route, once it has a leg. */
  route: Omit<RouteFeature, 'id' | 'name'> | null
  closed: boolean
}
/** Whether what is drawn becomes a transit route, as last chosen for each tool. */
const canBeTransit = (tool: Tool) => tool === 'route' || tool === 'line'
const isTransit = (tool: Tool) => canBeTransit(tool) && (readValue(`transit:${tool}`) ?? (tool === 'route' ? 'yes' : 'no')) === 'yes'
const isDrawn = (tool: Tool): tool is Drawing['tool'] => tool !== 'select' && tool !== 'point' && tool !== 'text'

export function drawTool(tools: MapTools): () => void {
  const { map, store, send } = tools
  let draft: Draft | null = null
  let cursor: LngLat | null = null
  let ahead: LngLat[] | null = null
  let straight = false
  let rest = 0
  const tool = () => view.get().tool

  const pathOf = ({ points, route, closed }: Draft): LngLat[] => (closed ? [...points, points[0]!] : route?.path ?? points)
  const show = () => {
    if (!draft) {
      send('draft', [])
      view.set({ drawing: null })
      return
    }
    const path = pathOf(draft)
    const { points, closed } = draft
    const last = path.at(-1)!
    const next = closed || !cursor ? null : ahead ?? [last, cursor]
    const outline = closed ? path : draft.tool === 'polygon' && points.length > 1 ? [...points, cursor ?? points[0]!, points[0]!] : null
    const total = [...path, ...(next?.slice(1) ?? [])]
    const items: Drawn[] = []
    if (outline) items.push(draw('area', '', { type: 'Polygon', coordinates: [outline] }, { kind: 'area' }))
    if (path.length > 1) items.push(draw('line', '', { type: 'LineString', coordinates: path }, { kind: 'line' }))
    if (next) items.push(draw('next', '', { type: 'LineString', coordinates: next }, { kind: 'next' }))
    const corners = draft.route ? draft.route.waypoints.map((position) => draft!.route!.path[position]!) : points
    corners.forEach((at, i) => items.push(draw(`corner${i}`, '', { type: 'Point', coordinates: at }, { kind: 'corner' })))
    if (draft.tool === 'measure') items.push(draw('label', '', { type: 'Point', coordinates: closed ? last : cursor ?? last }, { kind: 'label', text: miles(lengthMi(total)) }))
    send('draft', items)
    view.set({
      drawing: {
        tool: draft.tool, miles: lengthMi(path), straight, transit: canBeTransit(draft.tool) ? isTransit(draft.tool) : null,
        squareMiles: closed ? areaSqMi([[path]]) : draft.tool === 'polygon' && points.length > 2 ? areaSqMi([[[...points, points[0]!]]]) : null,
        canFinish: draft.tool !== 'measure' && points.length >= (draft.tool === 'polygon' ? 3 : 2),
      },
    })
  }

  // ---- Legs along streets, while drawing ----

  const stopFollowing = streets.add({
    waiting: () => (draft?.route ? waitingIn(draft.route) : []),
    fill(ends, way) {
      const filled = draft?.route && fillLeg(draft.route, ends, way)
      if (!filled) return
      draft!.route = filled
      show()
    },
  })
  const preview = () => {
    clearTimeout(rest)
    ahead = null
    if (draft?.tool !== 'route' || straight || !cursor) return
    const [mine, from, to] = [draft, pathOf(draft).at(-1)!, cursor]
    rest = window.setTimeout(() => {
      wayBetween(from, to).then((way) => {
        if (!way || draft !== mine || cursor !== to) return
        ahead = way
        show()
      }, () => {})
    }, REST_MS)
  }

  // ---- Adding and taking back points ----

  const changed = () => {
    ahead = null
    show()
    streets.look()
  }

  const addPoint = (at: LngLat) => {
    draft ??= { tool: tool() as Drawing['tool'], points: [], route: null, closed: false }
    if (String(draft.points.at(-1)) === String(at)) return
    draft.points = [...draft.points, at]
    if (draft.tool === 'route' && draft.points.length > 1) {
      const legs = draft.route ? legsOf(draft.route) : []
      const from = draft.route?.path.at(-1) ?? draft.points[0]!
      draft.route = { type: 'route', ...joinLegs([...legs, { path: [from, at], kind: straight ? 'straight' : 'pending' }]) }
    }
    changed()
  }
  const undoPoint = () => {
    if (!draft) return
    if (draft.closed) draft.closed = false
    else {
      draft.points = draft.points.slice(0, -1)
      if (draft.route) draft.route = draft.points.length < 2 ? null : { type: 'route', ...joinLegs(legsOf(draft.route).slice(0, -1)) }
      if (!draft.points.length) draft = null
    }
    changed()
  }
  const drop = () => {
    clearTimeout(rest)
    draft = null
    changed()
  }
  /** Saves the drawing if it has enough points. */
  const finish = (goTo: Tool | null = 'select') => {
    const mine = draft
    const canFinish = view.get().drawing?.canFinish
    if (mine?.tool === 'measure' && goTo === 'select') {
      // Stays on the map to be read.
      cursor = null
      return show()
    }
    if (mine && canFinish) {
      let id: Id = ''
      const transit = isTransit(mine.tool)
      store.edit(transit ? 'Draw transit route' : `Draw ${mine.tool}`, (project) => {
        if (mine.tool === 'polygon') id = addFeature(project, { type: 'polygon', parts: [[[...mine.points, mine.points[0]!]]] })
        else if (mine.route) id = addFeature(project, mine.route)
        else id = addFeature(project, { type: 'line', path: pathOf(mine), ...(transit && { name: nextName(project, 'Route') }) })
        if (transit) id = makeTransitRoute(project, id)!
      })
      select([id])
    }
    // After saving, so that legs still waiting for streets are always in one place or the other.
    drop()
    if (goTo) view.set({ tool: goTo })
  }

  const place = (at: LngLat) => {
    const isText = tool() === 'text'
    let id: Id = ''
    store.edit(isText ? 'Add text' : 'Add point', (project) => { 
      id = addFeature(project, isText ? { type: 'text', at, text: 'Text' } : { type: 'point', at, role: null })
      linkStops(project, [id])
    })
    select([id])
    if (isText) view.set({ tool: 'select' })
  }

  const isAtStart = ({ point }: MapMouseEvent) => {
    if (!draft || draft.points.length < 3) return false
    const [x, y] = xy(map)(draft.points[0]!)
    return Math.hypot(x - point.x, y - point.y) <= CLOSE_REACH
  }
  /** Where a click would put the next point. A route feature ends right where it started to become a loop. */
  const placeAt = (event: MapMouseEvent) =>
    isAtStart(event) && !event.originalEvent.altKey ? draft!.points[0]! : snapped(tools, { point: event.point, lngLat: event.lngLat, alt: event.originalEvent.altKey })

  const click = (event: MapMouseEvent) => {
    const now = tool()
    if (now === 'select') return
    const at = placeAt(event)
    if (now === 'point' || now === 'text') {
      if (event.originalEvent.detail === 1) place(at)
      return
    }
    // The first click of a double-click has added its point already.
    if (event.originalEvent.detail > 1) return finish()
    if (draft?.closed) drop()
    const closes = draft && draft.tool !== 'route' && isAtStart(event)
    if (!closes) return addPoint(at)
    draft!.closed = true
    if (draft!.tool === 'measure') show()
    else {
      show()
      finish()
    }
  }
  const move = (event: MapMouseEvent) => {
    if (tool() === 'select') return
    if (event.originalEvent.buttons) return
    map.getCanvasContainer().style.cursor = 'crosshair'
    if (!draft || draft.closed) return
    cursor = placeAt(event)
    preview()
    show()
  }
  map.on('click', click)
  map.on('mousemove', move)

  let before = tool()
  const stops = [
    view.subscribe(() => {
      const now = tool()
      if (now === before) return
      const was = before
      before = now
      straight = false
      map.getCanvasContainer().style.cursor = now === 'select' ? 'default' : 'crosshair'
      if (now !== 'select') {
        select([])
        view.set({ hover: null })
      }
      if (isDrawn(was) && draft) was === 'measure' ? drop() : finish(null)
    }),
    mapCommands.receive((command) => {
      if (command.do === 'finish') finish()
      else if (command.do === 'undoPoint') undoPoint()
      else if (command.do === 'cancel') drop()
      else if (command.do === 'straight') {
        straight = command.on
        ahead = null
        show()
      } else if (command.do === 'transit') {
        writeValue(`transit:${tool()}`, command.on ? 'yes' : 'no')
        show()
      }
    }),
  ]
  return () => {
    clearTimeout(rest)
    stopFollowing()
    for (const stop of stops) stop()
  }
}
