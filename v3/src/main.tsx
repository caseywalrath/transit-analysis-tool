import { createRoot } from 'react-dom/client'
import { followCosting } from './costingLink.ts'
import * as session from './session.ts'
import { mountMap } from './map/mount.ts'
import { followCorridors } from './corridors.ts'
import { followAreas } from './fetchAhead.ts'
import { followNearby } from './nearby.ts'
import { followUse } from './release.ts'
import { followResults } from './results.ts'
import { followTimeline } from './timeline.ts'
import { savedTheme, setTheme } from './theme.ts'
import { App } from './ui/App.tsx'
import { followBack } from './ui/back.ts'
import { followAddress } from './ui/link/linking.ts'
import { warmUp } from './worker/run.ts'

if (TESTING) Object.assign(window, { session })
setTheme(savedTheme())
followNearby()
followResults()
followCorridors()
followTimeline()
followCosting()
followBack()
void session.start().then(() => {
  createRoot(document.getElementById('root')!).render(<App mountMap={(element) => mountMap(element, session.store)} />)
  followAddress()
  followAreas()
  followUse()
  session.askToKeep()
  // Once the page has drawn, so that the first analysis does not wait for this.
  const whenIdle = window.requestIdleCallback ?? ((work: () => void) => setTimeout(work, 1500))
  setTimeout(() => whenIdle(warmUp, { timeout: 5000 }), 1000)
})
