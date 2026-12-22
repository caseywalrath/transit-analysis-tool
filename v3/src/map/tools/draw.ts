// The drawing tools. Nothing enters the project until a drawing is finished, so finishing is one undo step.
import type { Map as LibreMap, MapMouseEvent } from 'maplibre-gl'
import { wayBetween } from '../../data/streetRouting.ts'
import { areaSqMi } from '../../engines/areas.ts'
import { lengthMi } from '../../engines/paths.ts'
import { addFeature } from '../../project/add.ts'
import { endsOf, joinLegs, removeHandle, setLeg } from '../../project/shape.ts'
import type { Id, LngLat, RouteFeature } from '../../project/types.ts'
import { askStreets } from '../../streets.ts'
import { mapCommands, select, view, type Drawing, type Tool } from '../../view.ts'
import { draw, type Drawn } from '../scene.ts'
import { snapped, xy, type MapTools } from './edit.ts'

const CLOSE_REACH = 10
/** How long the pointer rests before the next leg is previewed along streets. */
const REST_MS = 450

interface Draft {
  tool: Drawing['tool']
  points: LngLat[]
  /** For Route, once it has a leg. Its legs still without an answer are in `stale`. */
  route: RouteFeature | null
  stale: Set<string>
  closed: boolean
}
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
    if (draft.tool === 'measure') items.push(draw('label', '', { type: 'Point', coordinates: closed ? last : cursor ?? last }, { kind: 'label', text: distance(lengthMi(total)) }))
    send('draft', items)
    view.set({
      drawing: {
        tool: draft.tool, miles: lengthMi(path), straight,
        squareMiles: closed ? areaSqMi([[path]]) : draft.tool === 'polygon' && points.length > 2 ? areaSqMi([[[...points, points[0]!]]]) : null,
        canFinish: draft.tool !== 'measure' && points.length >= (draft.tool === 'polygon' ? 3 : 2),
      },
    })
  }

  // ---- Legs along streets, while drawing ----

  const askLeg = (route: RouteFeature, leg: number) => {
    const mine = draft!
    const ends = endsOf(route, leg)
    const key = String(ends)
    mine.stale.add(key)
    view.set({ streets: 'waiting' })
    wayBetween(...ends).then(
      (way) => {
        if (draft !== mine || !mine.route) return
        const now = mine.route.waypoints.slice(1).findIndex((_, i) => String(endsOf(mine.route!, i)) === key)
        mine.stale.delete(key)
        if (way && now >= 0) mine.route = setLeg(mine.route, now, way)
        view.set({ streets: mine.stale.size ? 'waiting' : null })
        show()
      },
      () => { if (draft === mine && mine.stale.size) view.set({ streets: 'failed' }) },
    )
  }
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

  const addPoint = (at: LngLat) => {
    draft ??= { tool: tool() as Drawing['tool'], points: [], route: null, stale: new Set(), closed: false }
    if (String(draft.points.at(-1)) === String(at)) return
    draft.points = [...draft.points, at]
    if (draft.tool === 'route' && draft.points.length > 1) {
      const from = draft.route?.path.at(-1) ?? draft.points[0]!
      const added = joinLegs([{ path: [from, at], straight }])
      if (!draft.route) draft.route = { type: 'route', id: '', name: '', path: added.path, waypoints: added.waypoints, ...(straight && { straight: [0] }) }
      else {
        const { path, waypoints, straight: before = [] } = draft.route
        const legs = straight ? [...before, waypoints.length - 1] : before
        draft.route = { ...draft.route, path: [...path, at], waypoints: [...waypoints, path.length], ...(legs.length && { straight: legs }) }
      }
      if (!straight) askLeg(draft.route, draft.route.waypoints.length - 2)
    }
    ahead = null
    show()
  }
  const undoPoint = () => {
    if (!draft) return
    if (draft.closed) draft.closed = false
    else {
      draft.points = draft.points.slice(0, -1)
      if (draft.route) draft.route = draft.points.length < 2 ? null : (removeHandle(draft.route, { part: 0, ring: 0, index: draft.route.waypoints.length - 1 })!.feature as RouteFeature)
      if (!draft.points.length) draft = null
    }
    ahead = null
    show()
  }
  const drop = () => {
    clearTimeout(rest)
    draft = null
    ahead = null
    if (view.get().streets) view.set({ streets: null })
    show()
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
    drop()
    if (mine && canFinish) {
      let id: Id = ''
      store.edit(`Draw ${mine.tool}`, (project) => {
        if (mine.tool === 'polygon') id = addFeature(project, { type: 'polygon', parts: [[[...mine.points, mine.points[0]!]]] })
        else if (mine.route) id = addFeature(project, { type: 'route', path: mine.route.path, waypoints: mine.route.waypoints, ...(mine.route.straight && { straight: mine.route.straight }) })
        else id = addFeature(project, { type: 'line', path: pathOf(mine) })
      })
      const { route, stale } = mine
      if (route) askStreets(id, route.waypoints.slice(1).flatMap((_, leg) => (stale.has(String(endsOf(route, leg))) ? [leg] : [])))
      select([id])
    }
    if (goTo) view.set({ tool: goTo })
  }

  const place = (at: LngLat) => {
    const isText = tool() === 'text'
    let id: Id = ''
    store.edit(isText ? 'Add text' : 'Add point', (project) => { id = addFeature(project, isText ? { type: 'text', at, text: 'Text' } : { type: 'point', at, role: null }) })
    select([id])
    if (isText) view.set({ tool: 'select' })
  }

  const click = (event: MapMouseEvent) => {
    const now = tool()
    if (now === 'select') return
    const at = snapped(tools, { point: event.point, lngLat: event.lngLat, alt: event.originalEvent.altKey })
    if (now === 'point' || now === 'text') {
      if (event.originalEvent.detail === 1) place(at)
      return
    }
    // The first click of a double-click has added its point already.
    if (event.originalEvent.detail > 1) return finish()
    if (draft?.closed) drop()
    const [first] = draft?.points ?? []
    const [x, y] = first ? xy(map)(first) : [Infinity, Infinity]
    const closes = draft && draft.tool !== 'route' && draft.points.length > 2 && Math.hypot(x - event.point.x, y - event.point.y) <= CLOSE_REACH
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
    cursor = snapped(tools, { point: event.point, lngLat: event.lngLat, alt: event.originalEvent.altKey })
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
      }
    }),
  ]
  return () => {
    clearTimeout(rest)
    for (const stop of stops) stop()
  }
}

const distance = (miles: number) => (miles < 0.2 ? `${Math.round(miles * 5280).toLocaleString('en-US')} ft` : `${miles.toFixed(miles < 10 ? 2 : 1)} mi`)
