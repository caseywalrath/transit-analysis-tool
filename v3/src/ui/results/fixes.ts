// What the button beside a warning about a result does.
import { openedFeed } from '../../feeds.ts'
import { feedsIn } from '../../project/routes.ts'
import type { Id } from '../../project/types.ts'
import { crashDetails, runResult } from '../../results.ts'
import { store } from '../../session.ts'
import { openSettings } from '../../view.ts'
import { reloadApp } from '../../worker/run.ts'
import { chooseFiles, replaceFeed } from '../add/adding.ts'
import { runCommand } from '../commands.ts'
import { showCounts } from '../add/counts.ts'
import type { Fix } from '../warnings.ts'
import { LACKS } from './setupDraft.ts'

/** Opens the first choice of what a result is about. */
function change(): void {
  const control = document.querySelector<HTMLElement>('.subject select, .subject button')
  control?.focus()
  if (control instanceof HTMLSelectElement) try { control.showPicker() } catch { /* Not in every browser. It has the focus. */ }
  else control?.click()
}

/** Rejects when it could not be done. */
export async function fixResult(id: Id, fix: Fix): Promise<void> {
  switch (fix) {
    case 'retry': return runResult(id)
    case 'reload': return reloadApp()
    case 'change': return change()
    case 'replaceFeed': {
      const missing = feedsIn(store.get()).find(({ source }) => openedFeed({ source }) === null)
      return missing ? replaceFeed(missing.id) : runResult(id)
    }
    case 'removeForecast': return store.edit('Remove forecast', ({ results, study }) => {
      const { inputs } = results[id]!
      if (study.future) Object.assign(inputs, { future: null })
      else if ('future' in inputs) delete inputs.future
    })
    case 'copyDetails': return navigator.clipboard.writeText(crashDetails(id))
    case 'agency': return openSettings('paratransit')
    case 'countsTable': return showCounts()
    case 'countsFile': return chooseFiles()
    case 'addFeed': return runCommand(LACKS.feed)
    case 'drawRoute': return runCommand(LACKS.route)
  }
}
