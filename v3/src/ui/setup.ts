// Which analyses ask what they are about before they run.
import { isPlace } from '../analyses/index.ts'
import { activeArea, type SetUp } from '../areaState.ts'
import type { AnalysisKind, Project } from '../project/types.ts'

/** The question of Travel Times comes first, and how people travel in a Travelshed. The others only ask when nothing says what they are about. */
export function needsSetup(project: Project, kind: AnalysisKind, keys: readonly string[]): kind is SetUp {
  switch (kind) {
    case 'times': case 'reach': return true
    case 'microtransit': case 'commingling': case 'flows': return !activeArea(project) && !keys.some((key) => project.features[key]?.type === 'polygon')
    case 'areaProfile': return !activeArea(project) && !keys.some((key) => isPlace(project, key))
    default: return false
  }
}
