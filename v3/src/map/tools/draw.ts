// The drawing tools. Nothing enters the project until a drawing is finished, so finishing is one undo step.
import type { Map as LibreMap, MapMouseEvent } from 'maplibre-gl'
import { wayBetween } from '../../data/streetRouting.ts'
import { areaSqMi } from '../../engines/areas.ts'
import { lengthMi } from '../../engines/paths.ts'
import { miles } from '../../format.ts'
import { drawSettings } from '../../drawSettings.ts'
import { addFeature, nextName } from '../../project/add.ts'
import { waitingIn } from '../../project/pendingLegs.ts'
import { fillLeg, joinLegs, legsOf, savedAs, type Legs } from '../../project/shape.ts'
import { linkStops, makeTransitRoute } from '../../project/transit.ts'
import type { Id, LngLat } from '../../project/types.ts'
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
  /** For Line, once it has one. */
  legs: Legs | null
  /** For Polygon and Measure. */
  closed: boolean
}
const isDrawn = (tool: Tool): tool is Drawing['tool'] => tool !== 'select' && tool !== 'point' && tool !== 'text'

export function drawTool(tools: MapTools): () => void {
  const { map, store, send } = tools
  let draft: Draft | null = null
  let cursor: LngLat | null = null
  let ahead: LngLat[] | null = null
  let rest = 0
  const tool = () => view.get().tool

  const pathOf = ({ points, legs, closed }: Draft): LngLat[] => (closed ? [...points, points[0]!] : legs?.path ?? points)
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
    const corners = draft.legs ? draft.legs.waypoints.map((position) => path[position]!) : points
    corners.forEach((at, i) => items.push(draw(`corner${i}`, '', { type: 'Point', coordinates: at }, { kind: 'corner' })))
    // The length of the only one is the total.
    if (draft.tool === 'measure' && points.length + (next ? 1 : 0) > 2) {
      path.slice(1).forEach((to, i) => {
        const segment = [path[i]!, to]
        items.push(draw(`length${i}`, '', { type: 'LineString', coordinates: segment }, { kind: 'length', text: miles(lengthMi(segment)) }))
      })
    }
    if (draft.tool === 'measure') items.push(draw('label', '', { type: 'Point', coordinates: closed ? last : cursor ?? last }, { kind: 'label', text: miles(lengthMi(total)) }))
    send('draft', items)
    view.set({
      drawing: {
        tool: draft.tool, miles: lengthMi(path),
        squareMiles: closed ? areaSqMi([[path]]) : draft.tool === 'polygon' && points.length > 2 ? areaSqMi([[[...points, points[0]!]]]) : null,
        canFinish: draft.tool !== 'measure' && points.length >= (draft.tool === 'polygon' ? 3 : 2),
      },
    })
  }

  // ---- Legs along streets, while drawing ----

  const stopFollowing = streets.add({
    waiting: () => (draft?.legs ? waitingIn(draft.legs) : []),
    fill(ends, way) {
      const filled = draft?.legs && fillLeg(draft.legs, ends, way)
      if (!filled) return
      draft!.legs = filled
      show()
    },
  })
  const preview = () => {
    clearTimeout(rest)
    ahead = null
    if (draft?.tool !== 'line' || !drawSettings.get().streets || !cursor) return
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
    draft ??= { tool: tool() as Drawing['tool'], points: [], legs: null, closed: false }
    if (String(draft.points.at(-1)) === String(at)) return
    if (draft.tool === 'line' && draft.points.length) {
      const from = pathOf(draft).at(-1)!
      draft.legs = joinLegs([...(draft.legs ? legsOf(draft.legs) : []), { path: [from, at], kind: drawSettings.get().streets ? 'pending' : 'straight' }])
    }
    draft.points = [...draft.points, at]
    changed()
  }
  const undoPoint = () => {
    if (!draft) return
    if (draft.closed) draft.closed = false
    else {
      draft.points = draft.points.slice(0, -1)
      if (draft.legs) draft.legs = draft.points.length < 2 ? null : joinLegs(legsOf(draft.legs).slice(0, -1))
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
      const transit = mine.tool === 'line' && drawSettings.get().transit
      store.edit(transit ? 'Draw transit route' : `Draw ${mine.tool}`, (project) => {
        if (mine.legs) id = addFeature(project, { ...savedAs(legsOf(mine.legs)), ...(transit && { name: nextName(project, 'Route') }) })
        else id = addFeature(project, { type: 'polygon', parts: [[[...mine.points, mine.points[0]!]]] })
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
    const kind = drawSettings.get().point
    let id: Id = ''
    store.edit(isText ? 'Add text' : `Add ${kind}`, (project) => {
      id = addFeature(project, isText ? { type: 'text', at, text: 'Text' } : { type: 'point', at, role: kind === 'point' ? null : kind })
      linkStops(project, [id])
    })
    select([id])
    if (isText) view.set({ tool: 'select' })
  }

  /** The first point, when this event is there and would close the drawing. */
  const startAt = ({ point, originalEvent }: MapMouseEvent): LngLat | null => {
    if (!draft || draft.points.length < 3 || originalEvent.altKey) return null
    // Streets may have moved it from where it was clicked.
    const start = pathOf(draft)[0]!
    const [x, y] = xy(map)(start)
    return Math.hypot(x - point.x, y - point.y) <= CLOSE_REACH ? start : null
  }

  const free = ({ point, lngLat, originalEvent }: MapMouseEvent) => snapped(tools, { point, lngLat, alt: originalEvent.altKey })

  const click = (event: MapMouseEvent) => {
    const now = tool()
    if (now === 'select') return
    const start = startAt(event)
    const at = start ?? free(event)
    if (now === 'point' || now === 'text') {
      if (event.originalEvent.detail === 1) place(at)
      return
    }
    // The first click of a double-click has added its point already.
    if (event.originalEvent.detail > 1) return finish()
    if (draft?.closed) drop()
    if (!start || !draft) return addPoint(at)
    // A line gets one more leg, back to its start.
    if (draft.tool === 'line') addPoint(start)
    else draft.closed = true
    show()
    if (draft.tool !== 'measure') finish()
  }
  const move = (event: MapMouseEvent) => {
    if (tool() === 'select') return
    if (event.originalEvent.buttons) return
    map.getCanvasContainer().style.cursor = 'crosshair'
    if (!draft || draft.closed) return
    cursor = startAt(event) ?? free(event)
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
    }),
    // What comes next may follow streets now, or no longer.
    drawSettings.subscribe(() => {
      if (!draft) return
      preview()
      show()
    }),
  ]
  return () => {
    clearTimeout(rest)
    stopFollowing()
    for (const stop of stops) stop()
  }
}
