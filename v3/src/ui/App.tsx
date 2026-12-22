/** The empty app frame: project list on the left, map in the middle, details on the right. */
export function App() {
  return (
    <div className="app">
      <header className="header">
        <img src="mark.svg" alt="" width="28" height="28" />
        <h1>Transit Analysis Tool</h1>
        <span className="badge">Preview {APP_VERSION}</span>
        <a className="current" href="../">Current version</a>
      </header>
      <main className="workspace">
        <nav className="panel" aria-label="Project">
          <h2>Results</h2>
          <p>None yet</p>
          <h2>Features</h2>
          <p>None yet</p>
          <h2>Reference layers</h2>
          <p>None yet</p>
        </nav>
        <section className="map" aria-label="Map">
          <p>Map not built yet</p>
        </section>
        <aside className="panel" aria-label="Details">
          <h2>Details</h2>
          <p>Nothing selected</p>
        </aside>
      </main>
    </div>
  )
}
