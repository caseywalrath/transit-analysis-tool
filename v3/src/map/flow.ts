// The line that someone chose, of those that lead from one place to another: light dashes run along it, and the others step back.
import type { ExpressionSpecification, Map as LibreMap } from 'maplibre-gl'
import type { LngLat } from '../project/types.ts'
import type { Chosen, Drawn, SourceName } from './scene.ts'

/** In display pixels, and pixels a second. A dash is at least twice as long as it is wide. */
const [DASH, GAP, SPEED] = [7, 15, 30]
/** A line that is long on the screen has longer dashes instead of more. */
const MOST = 60
/** Half the usual frames, since the whole map is drawn again for each. */
const FRAME_MS = 32
const CLEAR = 'rgba(255,255,255,0)'

/** The colors along a line of this length on the screen, `moved` pixels after the first dash left. */
export function dashesAlong(length: number, width: number, moved: number, color: string): ExpressionSpecification {
  const usual = Math.max(DASH, 2 * width)
  const every = Math.max(usual + GAP, length / MOST)
  const dash = (every * usual) / (usual + GAP)
  const start = (moved % every) - every
  const ends = Array.from({ length: Math.ceil(length / every) + 2 }, (_, i) => start + i * every).flatMap((from) => [{ at: from / length, color }, { at: (from + dash) / length, color: CLEAR }])
  const first = ends.findLast(({ at }) => at <= 0)?.color ?? CLEAR
  return ['step', ['line-progress'], first, ...ends.filter(({ at }) => at > 0 && at < 1).flatMap(({ at, color: next }) => [at, next])] as unknown as ExpressionSpecification
}

/** `isCalm` is for people who ask for less motion. The others step back for them too. */
export function createFlow(map: LibreMap, send: (name: SourceName, items: readonly Drawn[]) => void, isCalm: boolean) {
  let chosen: Chosen | null = null
  let back: readonly string[] = []
  let isHeld = false
  let [frame, last, moved] = [0, 0, 0]

  const stepBack = (keys: readonly string[]) => {
    const now = new Set(keys)
    const before = new Set(back)
    for (const id of back) if (!now.has(id)) map.removeFeatureState({ source: 'results', id }, 'back')
    for (const id of keys) if (!before.has(id)) map.setFeatureState({ source: 'results', id }, { back: true })
    back = keys
  }
  const drawDashes = () => {
    const { path, width, color } = chosen!.line!
    const spots = path.map((at: LngLat) => map.project(at))
    const length = spots.slice(1).reduce((sum, { x, y }, i) => sum + Math.hypot(x - spots[i]!.x, y - spots[i]!.y), 0)
    if (length > 0) map.setPaintProperty('flow', 'line-gradient', dashesAlong(length, width, moved, color))
  }
  const step = (now: number) => {
    frame = requestAnimationFrame(step)
    if (now - last < FRAME_MS) return
    // Nothing else moves while the map does. After a hidden tab, they go on from where they were.
    if (!map.isMoving()) {
      moved += (Math.min(now - last, 100) * SPEED) / 1000
      drawDashes()
    }
    last = now
  }
  const draw = () => {
    cancelAnimationFrame(frame)
    const shown = isHeld ? null : chosen
    stepBack(shown?.back ?? [])
    const line = isCalm ? null : shown?.line ?? null
    send('flow', [...(line ? [line.item] : []), ...(shown?.said ? [shown.said] : [])])
    if (!line) return
    drawDashes()
    frame = requestAnimationFrame(step)
  }
  return {
    show(next: Chosen | null): void {
      if (next === chosen || (next && chosen && next.line?.item === chosen.line?.item && next.said === chosen.said && next.back.join() === chosen.back.join())) return
      if (next?.line?.item.properties.key !== chosen?.line?.item.properties.key) moved = 0
      chosen = next
      draw()
    },
    /** While a picture is taken, all lines are as they are without a choice. */
    hold(is: boolean): void {
      isHeld = is
      draw()
    },
    stop: () => cancelAnimationFrame(frame),
  }
}
