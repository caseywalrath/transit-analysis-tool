// Downloads the census figures of the study area in use while nobody waits for them. Streets are left out: they are large, and
// their servers are shared.
import { activeArea } from './areaState.ts'
import { boundsOf } from './engines/paths.ts'
import type { Box } from './engines/prefetchGrid.ts'
import { censusFor } from './project/forecast.ts'
import { store } from './session.ts'
import { run } from './worker/run.ts'

let last = ''
export function fetchAhead(): void {
  const project = store.get()
  const id = activeArea(project)
  const area = id && project.features[id]
  if (!area || area.type !== 'polygon' || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
  const boxes = area.parts.map(([outer]) => boundsOf(outer!)!.flat() as unknown as Box)
  const { future: _, ...census } = censusFor(project)
  const asking = JSON.stringify([boxes, census.level, census.year])
  if (asking === last) return
  last = asking
  void run('fetchAhead', { boxes, census }, { slot: 'ahead' }).catch(() => { if (last === asking) last = '' })
}

/** From now on, whenever a project gets a study area. */
export function followAreas(): void {
  const now = () => { const project = store.get(); return { project: project.id, area: activeArea(project) } }
  let before = now()
  store.subscribe(() => {
    const next = now()
    const isNew = next.project === before.project && next.area && next.area !== before.area
    before = next
    if (isNew) fetchAhead()
  })
}
