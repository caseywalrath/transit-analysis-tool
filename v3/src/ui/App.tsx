import { useProject, useSaveStatus } from './hooks.ts'
import { warnings } from './warnings.ts'

/** The app frame. */
export function App() {
  const name = useProject((project) => project.name)
  const status = useSaveStatus()
  return (
    <div className="app">
      <header className="header">
        <img src="mark.svg" alt="" width="24" height="24" />
        <h1>{name}</h1>
        {status === 'notSaved' && <span className="unsaved" role="status">{warnings.notSaved}</span>}
      </header>
      <main className="workspace">
        <section className="map" aria-label="Map" />
      </main>
    </div>
  )
}
