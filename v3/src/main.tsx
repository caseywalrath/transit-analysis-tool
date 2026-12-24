import { createRoot } from 'react-dom/client'
import { followCosting } from './costingLink.ts'
import * as session from './session.ts'
import { mountMap } from './map/mount.ts'
import { followNearby } from './nearby.ts'
import { followResults } from './results.ts'
import { savedTheme, setTheme } from './theme.ts'
import { App } from './ui/App.tsx'
import { followAddress } from './ui/link/linking.ts'

if (TESTING) Object.assign(window, { session })
setTheme(savedTheme())
followNearby()
followResults()
followCosting()
void session.start().then(() => {
  createRoot(document.getElementById('root')!).render(<App mountMap={(element) => mountMap(element, session.store)} />)
  followAddress()
})
