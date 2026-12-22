import { createRoot } from 'react-dom/client'
import * as session from './session.ts'
import { savedTheme, setTheme } from './theme.ts'
import { App } from './ui/App.tsx'

if (TESTING) Object.assign(window, { session })
setTheme(savedTheme())
void session.start().then(() => createRoot(document.getElementById('root')!).render(<App />))
