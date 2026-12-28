// Which analyses ask what they are about before they run.
import { isPlace } from '../analyses/index.ts'
import { activeArea, type SetUp } from '../areaState.ts'
import { isZone, microtransitZones } from '../project/microtransit.ts'
import { agencyOf } from '../project/paratransit.ts'
import type { AnalysisKind, Project } from '../project/types.ts'

/** Whether it asks before it runs. The question of Travel Times and Commute Flows comes first, and how people travel in a Travelshed. An area
    profile only asks when nothing says what it is about, and the zones also when a polygon has no service of its own. */
export function needsSetup(project: Project, kind: AnalysisKind, keys: readonly string[]): kind is SetUp {
  switch (kind) {
    case 'times': case 'reach': case 'flows': return true
    case 'microtransit': case 'commingling': {
      const chosen = keys.filter((key) => project.features[key]?.type === 'polygon')
      const zones = chosen.length ? chosen : microtransitZones(project)
      return !zones.length || !zones.every((id) => isZone(project, id)) || (kind === 'commingling' && (zones.length > 1 || agencyOf(project.study).trips === null))
    }
    case 'areaProfile': return !activeArea(project) && !keys.some((key) => isPlace(project, key))
    default: return false
  }
}
