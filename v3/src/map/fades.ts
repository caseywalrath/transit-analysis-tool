// The two moments when the map itself moves its colors: a result that appears for the first time, and a drawing that is finished.
import type { Map as LibreMap } from 'maplibre-gl'
import type { Project } from '../project/types.ts'
import type { Drawn, SourceName } from './scene.ts'

/** More shapes than this appear at once, since each is told its own state in every frame. */
const MOST = 2000

/** Results of the same project whose first answer has just come. */
export const answered = (before: Project | null, now: Project): ReadonlySet<string> =>
  new Set(!before || before.id !== now.id ? [] : Object.values(now.results).flatMap(({ id, output }) => (output && before.results[id] && !before.results[id].output ? [id] : [])))

export function createFades(map: LibreMap) {
  /** Those under way, each with what ends it at once. */
  const running = new Set<() => void>()
  function run(source: SourceName, name: string, items: readonly Drawn[], ms: number, at: (share: number) => number): void {
    const ids = items.map(({ properties }) => ({ source, id: properties.key }))
    if (!ids.length || ids.length > MOST) return
    const show = (share: number) => { for (const id of ids) map.setFeatureState(id, { [name]: at(share) }) }
    let frame = 0
    const end = () => {
      cancelAnimationFrame(frame)
      running.delete(end)
      for (const id of ids) map.removeFeatureState(id, name)
    }
    show(0)
    let since = 0
    const step = (now: number) => {
      since ||= now
      const share = (now - since) / ms
      if (share >= 1) return end()
      show(share)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    running.add(end)
  }
  return {
    appear: (items: readonly Drawn[]) => run('results', 'seen', items, 240, (share) => share),
    pulse: (items: readonly Drawn[]) => run('glow', 'pulse', items, 400, (share) => Math.sin(share * Math.PI)),
    /** Before a picture is taken, and when the map goes. */
    finish: () => { for (const end of [...running]) end() },
  }
}
