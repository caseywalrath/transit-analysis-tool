// A setup or a result makes way for a tool or the panel for GTFS feeds, and comes back once that is done, with what was chosen in it.
import { isPoint } from '../../analyses/index.ts'
import { areaState, type SetUp, type SetupChoices } from '../../areaState.ts'
import { keysChosen } from '../../feeds.ts'
import { isPath } from '../../project/shape.ts'
import type { Id, Project } from '../../project/types.ts'
import { store } from '../../session.ts'
import { select, view } from '../../view.ts'
import { adding } from '../add/adding.ts'
import { runCommand } from '../commands.ts'

/** The commands that bring what a setup lacks. */
export const LACKS = { point: 'draw.point', feed: 'add.gtfs', route: 'draw.transit', line: 'draw.line', polygon: 'draw.polygon' } as const
export type Lack = keyof typeof LACKS
/** Does `then` once that is over, unless something else was wanted after all. */
function bring(lack: Lack, then: () => void): void {
  runCommand(LACKS[lack])
  const [{ id }, { tool }] = [store.get(), view.get()]
  const check = () => {
    const now = view.get()
    const isOver = now.tool === 'select' && adding.get().step === 'closed'
    // Another tool or project was wanted after all.
    const isElsewhere = store.get().id !== id || (now.tool !== 'select' && now.tool !== tool)
    if (!isOver && !isElsewhere) return
    for (const stop of stops) stop()
    if (!isElsewhere && !now.presenting && !now.settingsOpen && !now.linkOpen) then()
  }
  const stops = [view.subscribe(check), adding.subscribe(check)]
}
export function leaveSetup(setup: SetUp, draft: SetupChoices, lack: Lack): void {
  areaState.set({ setup: null })
  bring(lack, () => areaState.set({ setup, draft }))
}
/** Draws a point for a result or a zone, which gets it and shows again. */
export const addPointTo = (id: Id, take: (draft: Project, points: string[]) => void): void => drawFor(id, 'point', isPoint, take)
/** The same with a line for a result. */
export const addLineTo = (id: Id, take: (draft: Project, lines: string[]) => void): void => drawFor(id, 'line', (project, key) => isPath(project.features[key]), take)
/** The same with a polygon, which can be told apart from what was there. */
export const addPolygonTo = (id: Id, take: (draft: Project, polygons: string[]) => void): void => drawFor(id, 'polygon', (project, key) => project.features[key]?.type === 'polygon', take)
function drawFor(id: Id, lack: Lack, isMeant: (project: Project, key: string) => boolean, take: (draft: Project, keys: string[]) => void): void {
  bring(lack, () => {
    const [project, { selected, shapes }] = [store.get(), view.get()]
    const drawn = keysChosen(project, selected, shapes).filter((key) => isMeant(project, key))
    if (!project.results[id] && !project.features[id]) return
    if (drawn.length) store.edit('Set inputs', (draft) => take(draft, drawn))
    select([id])
  })
}
