// What a position on screen snaps to: a point, else a corner or end of a line, else the line itself.
import type { LngLat } from '../engines/paths.ts'
import type { XY } from '../engines/boxHits.ts'
import { pointsOf } from '../project/items.ts'
import type { Feature } from '../project/types.ts'

export interface Snapped { at: LngLat; to: 'point' | 'corner' | 'line' }

export function snap([x, y]: XY, features: readonly Feature[], project: (at: LngLat) => XY, reach: number): Snapped | null {
  const best: Record<Snapped['to'], { at: LngLat; away: number } | null> = { point: null, corner: null, line: null }
  const offer = (to: Snapped['to'], at: LngLat, away: number) => { if (away <= reach && away < (best[to]?.away ?? Infinity)) best[to] = { at, away } }
  for (const feature of features) {
    if (feature.type === 'text') continue
    const isPoint = feature.type === 'point'
    const paths = feature.type === 'polygon' ? feature.parts.flat() : [pointsOf(feature)]
    for (const path of paths) {
      for (const at of path) {
        const [px, py] = project(at)
        offer(isPoint ? 'point' : 'corner', at, Math.hypot(px - x, py - y))
      }
      const stretch = stretchAt([x, y], path, project, reach)
      if (stretch) offer('line', stretch.at, stretch.away)
    }
  }
  const to = (['point', 'corner', 'line'] as const).find((kind) => best[kind])
  return to ? { at: best[to]!.at, to } : null
}

/** The stretch of a path or ring nearest to a position on screen, or null when none is within reach. */
export function stretchAt([x, y]: XY, path: readonly LngLat[], project: (at: LngLat) => XY, reach: number): { segIndex: number; at: LngLat; away: number } | null {
  let best: { segIndex: number; at: LngLat; away: number } | null = null
  let last: XY | null = null
  path.forEach((at, i) => {
    const now = project(at)
    if (last) {
      const [dx, dy] = [now[0] - last[0], now[1] - last[1]]
      const length = dx * dx + dy * dy
      const t = length ? Math.max(0, Math.min(1, ((x - last[0]) * dx + (y - last[1]) * dy) / length)) : 0
      const away = Math.hypot(last[0] + dx * t - x, last[1] + dy * t - y)
      const from = path[i - 1]!
      if (away <= reach && away < (best?.away ?? Infinity)) best = { segIndex: i - 1, at: [from[0] + (at[0] - from[0]) * t, from[1] + (at[1] - from[1]) * t], away }
    }
    last = now
  })
  return best
}
