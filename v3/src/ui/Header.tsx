import { Moon, Redo2, Sun, Undo2 } from 'lucide-react'
import { store } from '../session.ts'
import { setTheme } from '../theme.ts'
import { view } from '../view.ts'
import { leaveDrawing } from './actions.ts'
import { IconButton } from './controls/IconButton.tsx'
import { useProject, useRedoLabel, useSaveStatus, useTheme, useUndoLabel, useView } from './hooks.ts'
import { warnings } from './warnings.ts'

const toggleProject = () => {
  const { projectOpen, selected } = view.get()
  // The project shows only with Select, and leaving a tool may select what it drew, so that goes first.
  leaveDrawing()
  view.set({ projectOpen: selected.length > 0 || !projectOpen, selected: [], menu: null })
}

export function Header() {
  const name = useProject((project) => project.name)
  const status = useSaveStatus()
  const undo = useUndoLabel()
  const redo = useRedoLabel()
  const theme = useTheme()
  const open = useView((current) => current.projectOpen && !current.selected.length)
  return (
    <header className="header">
      <img src="mark.svg" alt="" width="24" height="24" />
      <h1>
        <button type="button" className="project-name" aria-expanded={open} onClick={toggleProject}>
          {name}
        </button>
      </h1>
      {status === 'notSaved' && (
        <span className="unsaved" role="status">
          {warnings.notSaved}
        </span>
      )}
      <IconButton icon={Undo2} label={undo ? `Undo ${undo.toLowerCase()}` : 'Undo'} disabled={!undo} onClick={store.undo} />
      <IconButton icon={Redo2} label={redo ? `Redo ${redo.toLowerCase()}` : 'Redo'} disabled={!redo} onClick={store.redo} />
      <div className="header-end">
        <IconButton icon={theme === 'dark' ? Sun : Moon} label={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} />
      </div>
    </header>
  )
}
