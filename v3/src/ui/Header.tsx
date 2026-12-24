import { BusFront, ChartColumn, FileUp, Link2, MapPin, Moon, Plus, Presentation, Redo2, Settings, Sun, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { costingLink, rowsFor, somethingWaits } from '../costingLink.ts'
import type { CostingPair } from '../project/types.ts'
import { store } from '../session.ts'
import { setTheme } from '../theme.ts'
import { view } from '../view.ts'
import { reloadApp } from '../worker/run.ts'
import { analyzeMenu, leaveDrawing } from './actions.ts'
import { chooseFiles, openPanel, stopAdding } from './add/adding.ts'
import { IconButton } from './controls/IconButton.tsx'
import { Button } from './controls/Button.tsx'
import { MenuButton, type MenuItem } from './controls/Menu.tsx'
import { Notice } from './controls/Notice.tsx'
import { ExportMenu } from './ExportMenu.tsx'
import { useProject, useRedoLabel, useSaveStatus, useStore, useTheme, useUndoLabel, useUpdated, useView } from './hooks.ts'
import { setLinkOpen } from './link/linking.ts'
import { startPresenting } from './presenting.ts'
import { ProjectMenu } from './ProjectMenu.tsx'
import { warnings } from './warnings.ts'

/** Shown only on a project from the costing tool, with a dot when something waits there. */
function LinkFlag({ pair }: { pair: CostingPair }) {
  const isOpen = useView((current) => current.linkOpen && current.tool === 'select')
  const isWaiting = somethingWaits(rowsFor(pair, useStore(costingLink)))
  return <IconButton icon={Link2} label={isWaiting ? 'Costing link, changed' : 'Costing link'} dot={isWaiting} pressed={isOpen} onClick={() => setLinkOpen(!isOpen)} />
}

const toggleSettings = () => {
  const isShown = view.get().settingsOpen && view.get().tool === 'select'
  // They show only with Select, and leaving a tool may select what it drew, which closes them.
  leaveDrawing()
  stopAdding()
  view.set({ settingsOpen: !isShown, linkOpen: false, menu: null })
}

const ADD: MenuItem[] = [
  { label: 'File', icon: FileUp, onSelect: chooseFiles },
  { label: 'Timetables', icon: BusFront, about: 'From transit agencies here', onSelect: () => openPanel('timetables') },
  { label: 'Places', icon: MapPin, about: 'From OpenStreetMap', onSelect: () => openPanel('places') },
]

export function Header() {
  const project = useProject((current) => current)
  const { name } = project
  const status = useSaveStatus()
  const isUpdated = useUpdated()
  const undo = useUndoLabel()
  const redo = useRedoLabel()
  const theme = useTheme()
  const settingsOpen = useView((current) => current.settingsOpen && current.tool === 'select')
  const [menu, setMenu] = useState<DOMRect | null>(null)
  // Another project was opened from it.
  useEffect(() => setMenu(null), [project.id])
  return (
    <header className="header">
      <img src="mark.svg" alt="" width="24" height="24" />
      <h1>
        <button type="button" className="project-name" aria-haspopup="dialog" aria-expanded={menu !== null} onClick={({ currentTarget }) => setMenu(menu ? null : currentTarget.getBoundingClientRect())}>
          {name}
        </button>
      </h1>
      {project.costing && <LinkFlag pair={project.costing} />}
      {menu && <ProjectMenu at={menu} onClose={() => setMenu(null)} />}
      {status === 'notSaved' && (
        <span className="unsaved" role="status">
          {warnings.notSaved}
        </span>
      )}
      {isUpdated && <Notice kind="warn" text={warnings.updated} action={{ label: 'Reload', onClick: () => void reloadApp() }} />}
      <IconButton icon={Undo2} label={undo ? `Undo ${undo.toLowerCase()}` : 'Undo'} disabled={!undo} onClick={store.undo} />
      <IconButton icon={Redo2} label={redo ? `Redo ${redo.toLowerCase()}` : 'Redo'} disabled={!redo} onClick={store.redo} />
      <div className="header-end">
        <MenuButton label="Add" kind="quiet" icon={Plus} items={ADD} />
        <MenuButton label="Analyze" kind="quiet" icon={ChartColumn} items={analyzeMenu(project)} />
        <ExportMenu />
        <Button kind="quiet" icon={Presentation} onClick={startPresenting}>Present</Button>
        <IconButton icon={Settings} label="Settings" pressed={settingsOpen} onClick={toggleSettings} />
        <IconButton icon={theme === 'dark' ? Sun : Moon} label={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} />
      </div>
    </header>
  )
}
