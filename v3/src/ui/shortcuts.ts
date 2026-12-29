// Every keyboard shortcut that works anywhere in the app.
import { drawSettings, setDrawSettings } from '../drawSettings.ts'
import { sections } from '../project/list.ts'
import { store } from '../session.ts'
import { mapCommands, select, view, type Drawing, type Tool } from '../view.ts'
import { adding, stopAdding } from './add/adding.ts'
import { runCommand } from './commands.ts'
import { chooseTool, deleteChosen, duplicate, startRename, toggleHidden } from './actions.ts'
import { stopPresenting } from './presenting.ts'
import { groupOf } from './visibility.ts'

function focusSearch(): void {
  view.set({ listOpen: true })
  // A list that was folded is only focusable once it has been drawn.
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.search input')?.select())
}

/** Every listed feature and transit route. Drawings and stops of a transit route come with it. */
const everything = () =>
  sections(store.get())
    .flatMap(({ rows }) => rows.flatMap((row) => row.members ?? [row]))
    .filter(({ kind }) => kind === 'feature' || kind === 'transitRoute')
    .map(({ id }) => id)

/** One step back at a time: how to select, a file not added yet, the chosen point, the tool, the settings, the selection. */
function escape(): void {
  const { handle, tool, settingsOpen, linkOpen, selected, shapes, boxing, picking } = view.get()
  if (picking) view.set({ picking: false })
  else if (adding.get().step !== 'closed') stopAdding()
  else if (handle) view.set({ handle: null })
  else if (tool !== 'select') view.set({ tool: 'select' })
  else if (settingsOpen || linkOpen) view.set({ settingsOpen: false, linkOpen: false })
  // Back from a hexagon to the whole result.
  else if (selected.length === 1 && shapes.length) view.set({ shapes: [] })
  else if (selected.length) select([])
  else if (boxing) view.set({ boxing: false })
}
function rename(): void {
  const { selected } = view.get()
  const target = selected.length === 1 ? selected[0]! : groupOf(store.get(), selected)
  if (target) startRename(target)
}

const TOOL_KEYS: Record<string, Tool> = { v: 'select', a: 'select', s: 'point', l: 'line', p: 'polygon', t: 'text', m: 'measure' }

const undoPoint = () => mapCommands.send({ do: 'undoPoint' })
/** While something is being drawn, these come first. */
const DRAWING: Record<string, (drawing: Drawing) => void> = {
  // Finishing with too few points would throw the drawing away.
  enter: ({ tool, canFinish }) => { if (canFinish || tool === 'measure') mapCommands.send({ do: 'finish' }) },
  escape: () => mapCommands.send({ do: 'cancel' }),
  backspace: undoPoint,
  delete: undoPoint,
  'mod+z': undoPoint,
}

/** `mod` is Ctrl, or Cmd on a Mac. */
const SHORTCUTS: Record<string, () => void> = {
  'mod+z': () => store.undo(),
  'mod+shift+z': () => store.redo(),
  'mod+y': () => store.redo(),
  delete: deleteChosen,
  backspace: deleteChosen,
  // With some of its transit routes chosen, it is not about the whole timetable.
  'mod+d': () => { const { selected, shapes } = view.get(); if (!shapes.length || !selected.some((id) => store.get().layers[id])) duplicate(selected) },
  escape,
  'mod+a': () => select(everything()),
  h: () => toggleHidden(view.get().selected),
  f2: rename,
  // Changes the line being drawn without taking the pointer off the map.
  r: () => { if (view.get().tool === 'line') setDrawSettings({ streets: !drawSettings.get().streets }) },
  '/': focusSearch,
  'mod+f': focusSearch,
  'mod+k': focusSearch,
  // The browser's own would print the panels, and the map blank.
  'mod+p': () => runCommand('export.print'),
  ...Object.fromEntries(Object.entries(TOOL_KEYS).map(([key, tool]) => [key, () => chooseTool(tool)])),
}

const OWN_KEYS = 'input, textarea, select, [contenteditable], dialog, [role="menu"], [role="dialog"]'
/** A slider has nothing of its own to undo, unlike a field with text. */
const undoesOn = (event: KeyboardEvent) => (event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase()) && (event.target as Element).matches?.('input[type="range"]')

export function handleShortcut(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || (!undoesOn(event) && (event.target as Element).closest?.(OWN_KEYS))) return
  // What is selected cannot be seen then, so no key may change it.
  if (view.get().presenting) {
    if (event.key === 'Escape') stopPresenting()
    else if (event.key.toLowerCase() === 'p' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      runCommand('export.print')
    }
    return
  }
  const key = event.key.toLowerCase()
  // Shift only matters for redo; "/" needs it on some keyboards.
  const name = `${event.ctrlKey || event.metaKey ? 'mod+' : ''}${event.shiftKey && key === 'z' ? 'shift+' : ''}${key}`
  const { drawing } = view.get()
  // Enter presses a focused button. Not the tool in use, which would leave the drawing, nor a switch just clicked, which Space turns.
  const pressing = name === 'enter' && (event.target as Element).closest?.('button:not([role="toolbar"] [aria-pressed="true"], [role="switch"]), a')
  const step = drawing && !pressing ? DRAWING[name] : undefined
  const run = step ? () => step(drawing!) : SHORTCUTS[name]
  if (!run) return
  event.preventDefault()
  run()
}
