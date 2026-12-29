// Dialog requests and the last area used are per project. Selecting a boundary is not an undoable project change.
import { readValue, writeValue } from './storage.ts'
import { createStore, view } from './view.ts'
import type { TravelMap, TravelView } from './project/travelshed.ts'
import { isStudyArea, studyAreas } from './project/studyAreas.ts'
import type { AnalysisKind, DayType, FlowLines, Id, NetworkChoice, Project, ReachResult, RouteChoice, ZoneService } from './project/types.ts'

type Request = { type: 'add' } | { type: 'remove'; ids: readonly Id[] } | { type: 'demote'; id: Id }
/** The analyses that can ask what they are about before they run. */
export type SetUp = Extract<AnalysisKind, 'areaProfile' | 'reach' | 'times' | 'microtransit' | 'flows'>
/** What is chosen in a setup. It is kept while something is added that it lacked. Each analysis has some of it. */
export interface SetupChoices {
  /** Null until someone changes it, as are the next two. */
  ids: string[] | null
  field: { areaId?: Id; around?: Id[] } | null
  /** Of Travel Times between places: where trips end, when that is not where they start. */
  ends: string[] | null
  /** Of Travel Times. Null until someone chooses what it is about. */
  view: TravelView | null
  isTo: boolean
  map: TravelMap
  /** Of Travel Times by transit. */
  routes: RouteChoice
  minutes: number | null
  network: NetworkChoice | 'proposed'
  ride: { day?: DayType; from: number; to: number }
  /** Of Travel Times from some places. Only how people travel and the minutes count. */
  travel: ReachResult['inputs']
  /** Of Commute Flows. */
  show: 'work' | 'home' | 'connections'
  /** Locations that stand for the cities in them. */
  split: Id[]
  lines: FlowLines
  overTime: boolean
  /** Of polygons that are no microtransit zones. */
  service: ZoneService
}
export const areaState = createStore<{ request: Request | null; drawing: Id | null; setup: SetUp | null; draft: SetupChoices | null }>({ request: null, drawing: null, setup: null, draft: null })
export const closeArea = () => areaState.set({ request: null })
export const addArea = () => {
  view.set({ tool: 'select', settingsOpen: false, linkOpen: false, menu: null })
  areaState.set({ request: { type: 'add' }, setup: null })
}
export function activeArea(project: Project) {
  const last = readValue('activeArea:' + project.id)
  return last && isStudyArea(project, last) ? last : project.study.areaId ?? studyAreas(project)[0]?.id
}
export function rememberArea(project: Project, id: Id) {
  if (isStudyArea(project, id)) writeValue('activeArea:' + project.id, id)
}
