import { areaState } from '../../areaState.ts'
import { setStudyArea } from '../../project/studyAreas.ts'
// The drawing tools. Nothing enters the project until a drawing is finished, so finishing is one undo step.
import type { Map as LibreMap, MapMouseEvent } from 'maplibre-gl'
import { wayBetween } from '../../data/streetRouting.ts'
import { directionOf, square, squareWith, type Figure } from '../../engines/arcs.ts'
import { areaSqMi } from '../../engines/areas.ts'
import { bearing, distMi, lengthMi } from '../../engines/paths.ts'
import { measured, miles } from '../../format.ts'
import { drawSettings } from '../../drawSettings.ts'
import { addFeature, nextName } from '../../project/add.ts'
import { waitingIn } from '../../project/pendingLegs.ts'
import { setZoned } from '../../project/microtransit.ts'
import { figureOf, fillLeg, joinLegs, legsOf, savedAs, type Legs } from '../../project/shape.ts'
import { linkStops, makeTransitRoute } from '../../project/transit.ts'
import type { Id, LngLat } from '../../project/types.ts'
import { streets } from '../../streets.ts'
import { mapCommands, select, view, type Drawing, type Tool } from '../../view.ts'
import { onPress, type Press } from '../press.ts'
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
  /** A shape pulled from its one point to the pointer. */
  figure: Figure | null
}
type Aim = Pick<Press, 'point' | 'lngLat' | 'shift' | 'alt'>
const aimOf = ({ point, lngLat, originalEvent }: MapMouseEvent): Aim => ({ point, lngLat, shift: originalEvent.shiftKey, alt: originalEvent.altKey })
/** How far a tick across a path is turned at one of its corners, in degrees: halfway between the ways it comes and goes. */
function acrossAt(path: readonly LngLat[], at: number): number {
  const [before, after] = [path[at - 1], path[at + 1]]
  const [comes, goes] = [before && bearing(before, path[at]!), after && bearing(path[at]!, after)]
  const way = comes == null || goes == null ? comes ?? goes ?? 90 : comes + ((goes - comes + 540) % 360 - 180) / 2
  return way + 90
}
const isDrawn = (tool: Tool): tool is Drawing['tool'] => tool !== 'select' && tool !== 'point' && tool !== 'text'

export function drawTool(tools: MapTools): () => void {
  const { map, store, send } = tools
  let draft: Draft | null = null
  let cursor: LngLat | null = null
  let ahead: LngLat[] | null = null
  let rest = 0
  const tool = () => view.get().tool

  const pulled = ({ figure, points }: Draft, to = cursor) => (figure && to ? figureOf(figure, points[0]!, to, map.getBearing()) : null)
  const pathOf = ({ points, legs, closed }: Draft): LngLat[] => (closed ? [...points, points[0]!] : legs?.path ?? points)
  const show = () => {
    if (!draft) {
      send('draft', [])
      view.set({ drawing: null })
      return
    }
    if (draft.figure) return showPulled(draft)
    const path = pathOf(draft)
    const { points, closed } = draft
    const last = path.at(-1)!
    const next = closed || !cursor ? null : ahead ?? [last, cursor]
    const outline = closed ? path : draft.tool === 'polygon' && points.length > 1 ? [...points, cursor ?? points[0]!, points[0]!] : null
    const total = [...path, ...(next?.slice(1) ?? [])]
    const items: Drawn[] = []
    if (outline) items.push(draw('area', '', { type: 'Polygon', coordinates: [outline] }, { kind: 'area' }))
    if (path.length > 1) items.push(draw('line', '', { type: 'LineString', coordinates: path }, { kind: draft.tool === 'measure' ? 'measured' : 'line' }))
    if (next) items.push(draw('next', '', { type: 'LineString', coordinates: next }, { kind: draft.tool === 'measure' ? 'measured' : 'next' }))
    const corners = draft.legs ? draft.legs.waypoints.map((position) => path[position]!) : points
    corners.forEach((at, i) => items.push(draw(`corner${i}`, '', { type: 'Point', coordinates: at }, draft!.tool === 'measure' ? { kind: 'tick', turn: acrossAt(total, i) } : { kind: 'corner' })))
    // The length of the only one is the total.
    if (draft.tool === 'measure' && points.length + (next ? 1 : 0) > 2) {
      path.slice(1).forEach((to, i) => {
        const segment = [path[i]!, to]
        items.push(draw(`length${i}`, '', { type: 'LineString', coordinates: segment }, { kind: 'length', text: measured(lengthMi(segment), drawSettings.get().unit) }))
      })
    }
    if (draft.tool === 'measure') items.push(draw('label', '', { type: 'Point', coordinates: closed ? last : cursor ?? last }, { kind: 'label', text: measured(lengthMi(total), drawSettings.get().unit) }))
    send('draft', items)
    view.set({
      drawing: {
        tool: draft.tool, miles: lengthMi(path),
        squareMiles: closed ? areaSqMi([[path]]) : draft.tool === 'polygon' && points.length > 2 ? areaSqMi([[[...points, points[0]!]]]) : null,
        radius: null, isPulled: false,
        canFinish: draft.tool !== 'measure' && points.length >= (draft.tool === 'polygon' ? 3 : 2),
      },
    })
  }

  const showPulled = (now: Draft) => {
    const { parts } = pulled(now) ?? { parts: [] }
    const [from, ring] = [now.points[0]!, parts[0]?.[0]]
    send('draft', [
      ...(ring ? [draw('area', '', { type: 'Polygon', coordinates: [ring] }, { kind: 'area' }), draw('line', '', { type: 'LineString', coordinates: ring }, { kind: 'line' })] : []),
      draw('corner', '', { type: 'Point', coordinates: from }, { kind: 'corner' }),
    ])
    view.set({ drawing: {
      tool: 'polygon', miles: ring ? lengthMi(ring) : 0, squareMiles: ring ? areaSqMi(parts) : 0,
      radius: now.figure === 'circle' ? distMi(from, cursor ?? from) : null, isPulled: true, canFinish: false,
    } })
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
    const { shape } = drawSettings.get()
    draft ??= { tool: tool() as Drawing['tool'], points: [], legs: null, closed: false, figure: tool() === 'polygon' && shape !== 'free' ? shape : null }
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
      const zone = mine.tool === 'polygon' && drawSettings.get().zone
      store.edit(transit ? 'Draw transit route' : zone ? 'Draw microtransit zone' : `Draw ${mine.tool}`, (project) => {
        if (mine.legs) id = addFeature(project, { ...savedAs(legsOf(mine.legs)), ...(transit && { name: nextName(project, 'Route') }) })
        else id = addFeature(project, { type: 'polygon', parts: [[[...mine.points, mine.points[0]!]]], ...(zone && { name: nextName(project, 'Zone') }) })
        if (zone) setZoned(project, id, true)
        if (mine.tool === 'polygon' && areaState.get().drawing === project.id) setStudyArea(project, id, true)
        if (transit) id = makeTransitRoute(project, id)!
      })
      select([id])
      mapCommands.send({ do: 'drawn', id })
    }
    // After saving, so that legs still waiting for streets are always in one place or the other.
    drop()
    if (goTo) view.set({ tool: goTo })
  }

  /** Saves a shape pulled this far, unless it is flat. */
  const complete = (to: LngLat) => {
    const made = draft && pulled(draft, to)
    if (!made || !(areaSqMi(made.parts) > 0)) return
    let id: Id = ''
    const { zone } = drawSettings.get()
    store.edit(zone ? 'Draw microtransit zone' : 'Draw polygon', (project) => {
      id = addFeature(project, { type: 'polygon', ...made, ...(zone && { name: nextName(project, 'Zone') }) })
      if (zone) setZoned(project, id, true)
      if (areaState.get().drawing === project.id) setStudyArea(project, id, true)
    })
    select([id])
    mapCommands.send({ do: 'drawn', id })
    drop()
    view.set({ tool: 'select' })
  }

  const place = (at: LngLat, more: boolean) => {
    const isText = tool() === 'text'
    const kind = drawSettings.get().point
    let id: Id = ''
    store.edit(isText ? 'Add text' : `Add ${kind}`, (project) => {
      id = addFeature(project, isText ? { type: 'text', at, text: 'Text' } : { type: 'point', at, role: kind === 'point' ? null : kind })
      linkStops(project, [id])
    })
    select([id])
    mapCommands.send({ do: 'drawn', id })
    if (isText || !more) view.set({ tool: 'select' })
  }

  /** The first point, when this event is there and would close the drawing. */
  const startAt = ({ point, alt }: Aim): LngLat | null => {
    if (!draft || draft.points.length < 3 || alt) return null
    // Streets may have moved it from where it was clicked.
    const start = pathOf(draft)[0]!
    const [x, y] = xy(map)(start)
    return Math.hypot(x - point.x, y - point.y) <= CLOSE_REACH ? start : null
  }

  /** With Shift, square to the stretch before, or for the first one to the window. Not where streets decide. */
  const squared = ({ lngLat }: Aim, { tool, points }: Draft, path: LngLat[]): LngLat => {
    const from = path.at(-1)!
    const at = square(from, [lngLat.lng, lngLat.lat], path.length > 1 ? directionOf(path.at(-2)!, from) : (-map.getBearing() * Math.PI) / 180)
    if (tool !== 'polygon' || points.length < 3) return at
    // Where the last side would be square to the first as well.
    const fit = squareWith(from, at, points[0]!, directionOf(points[0]!, points[1]!))
    const [[x, y], [px, py]] = [xy(map)(fit ?? at), xy(map)(at)]
    return fit && Math.hypot(x - px, y - py) <= CLOSE_REACH ? fit : at
  }
  const free = (aim: Aim) => (aim.shift && draft && !draft.closed && !draft.figure && !(draft.tool === 'line' && drawSettings.get().streets) ? squared(aim, draft, pathOf(draft)) : snapped(tools, aim))

  const click = (event: MapMouseEvent) => {
    const now = tool()
    if (now === 'select') return
    const aim = aimOf(event)
    const start = startAt(aim)
    const at = start ?? free(aim)
    if (now === 'point' || now === 'text') {
      if (event.originalEvent.detail === 1) place(at, aim.shift)
      return
    }
    if (draft?.figure) return complete(at)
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
  let last: Aim | null = null
  const follow = (aim: Aim) => {
    last = aim
    if (!draft || draft.closed) return
    cursor = startAt(aim) ?? free(aim)
    preview()
    show()
  }
  const move = (event: MapMouseEvent) => {
    if (tool() === 'select') return
    if (event.originalEvent.buttons) return
    map.getCanvasContainer().style.cursor = 'crosshair'
    follow(aimOf(event))
  }
  map.on('click', click)
  map.on('mousemove', move)
  // Shift takes effect without moving the pointer.
  const turn = ({ key, type }: KeyboardEvent) => { if (key === 'Shift' && draft && last && tool() !== 'select') follow({ ...last, shift: type === 'keydown' }) }
  addEventListener('keydown', turn)
  addEventListener('keyup', turn)
  // A shape can also be pulled in one go.
  const stopPress = onPress(map, (press) => {
    if (tool() !== 'polygon' || drawSettings.get().shape === 'free') return null
    return {
      move(now) {
        if (!draft) addPoint(free(press))
        follow(now)
      },
      end() {
        if (cursor) complete(cursor)
      },
      cancel: drop,
    }
  })

  let before = tool()
  let { shape } = drawSettings.get()
  const stops = [
    stopPress,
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
      if (was === 'polygon') areaState.set({ drawing: null })
    }),
    mapCommands.receive((command) => {
      if (command.do === 'finish') finish()
      else if (command.do === 'undoPoint') undoPoint()
      else if (command.do === 'cancel') drop()
    }),
    // What comes next may follow streets now, or no longer.
    drawSettings.subscribe(() => {
      const was = shape
      shape = drawSettings.get().shape
      if (!draft) return
      if (shape !== was && draft.tool === 'polygon') return drop()
      preview()
      show()
    }),
  ]
  return () => {
    clearTimeout(rest)
    removeEventListener('keydown', turn)
    removeEventListener('keyup', turn)
    stopFollowing()
    for (const stop of stops) stop()
  }
}
