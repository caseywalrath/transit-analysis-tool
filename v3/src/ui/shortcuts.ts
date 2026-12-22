// Every keyboard shortcut that works anywhere in the app.
import { sections } from '../project/list.ts'
import { store } from '../session.ts'
import { select, view } from '../view.ts'
import { deleteItems, groupOf, startRename, toggleHidden } from './actions.ts'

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

function escape(): void {
  if (view.get().selected.length) select([])
  else view.set({ projectOpen: false })
}
function rename(): void {
  const { selected } = view.get()
  const target = selected.length === 1 ? selected[0]! : groupOf(store.get(), selected)
  if (target) startRename(target)
}

/** `mod` is Ctrl, or Cmd on a Mac. */
const SHORTCUTS: Record<string, () => void> = {
  'mod+z': () => store.undo(),
  'mod+shift+z': () => store.redo(),
  'mod+y': () => store.redo(),
  delete: () => deleteItems(view.get().selected),
  backspace: () => deleteItems(view.get().selected),
  escape,
  'mod+a': () => select(everything()),
  h: () => toggleHidden(view.get().selected),
  f2: rename,
  '/': focusSearch,
  'mod+f': focusSearch,
}

const OWN_KEYS = 'input, textarea, select, [contenteditable], dialog, [role="menu"], [role="dialog"]'

export function handleShortcut(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || (event.target as Element).closest?.(OWN_KEYS)) return
  const key = event.key.toLowerCase()
  // Shift only matters for redo; "/" needs it on some keyboards.
  const name = `${event.ctrlKey || event.metaKey ? 'mod+' : ''}${event.shiftKey && key === 'z' ? 'shift+' : ''}${key}`
  const run = SHORTCUTS[name]
  if (!run) return
  event.preventDefault()
  run()
}
