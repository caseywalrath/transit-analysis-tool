// A setup makes way for a tool or the panel for GTFS feeds, and comes back once that is done, with what was chosen in it.
import { areaState, type SetupDraft } from '../../areaState.ts'
import { store } from '../../session.ts'
import { view } from '../../view.ts'
import { adding } from '../add/adding.ts'
import { runCommand } from '../commands.ts'

/** The commands that bring what a setup lacks. */
export const LACKS = { point: 'draw.point', feed: 'add.gtfs', route: 'draw.transit' } as const
export function leaveSetup(draft: SetupDraft, lack: keyof typeof LACKS): void {
  areaState.set({ setup: null })
  runCommand(LACKS[lack])
  const [{ id }, { tool }] = [store.get(), view.get()]
  const check = () => {
    const now = view.get()
    const isOver = now.tool === 'select' && adding.get().step === 'closed'
    // Another tool or project was wanted after all.
    const isElsewhere = store.get().id !== id || (now.tool !== 'select' && now.tool !== tool)
    if (!isOver && !isElsewhere) return
    for (const stop of stops) stop()
    if (!isElsewhere && !now.presenting && !now.settingsOpen && !now.linkOpen) areaState.set({ setup: 'reach', draft })
  }
  const stops = [view.subscribe(check), adding.subscribe(check)]
}
