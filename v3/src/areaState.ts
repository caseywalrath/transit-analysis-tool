// Dialog requests and the last area used are per project. Selecting a boundary is not an undoable project change.
import { readValue, writeValue } from './storage.ts'
import { createStore, view } from './view.ts'
import { isStudyArea, studyAreas } from './project/studyAreas.ts'
import type { Project, Id, AnalysisKind, ReachResult } from './project/types.ts'

type Request = { type: 'add' } | { type: 'remove'; ids: readonly Id[] } | { type: 'demote'; id: Id }
/** The analyses that can ask what they are about before they run. */
export type SetUp = Extract<AnalysisKind, 'areaProfile' | 'reach' | 'times' | 'microtransit' | 'commingling' | 'flows'>
/** What was chosen in the setup of a Travelshed before something had to be added for it. */
export interface SetupDraft { inputs: ReachResult['inputs'] }
export const areaState = createStore<{ request: Request | null; drawing: Id | null; setup: SetUp | null; draft: SetupDraft | null }>({ request: null, drawing: null, setup: null, draft: null })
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
