import { Eye, EyeOff } from 'lucide-react'
import { memo, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { rename } from '../../project/arrange.ts'
import { nameOf, type Item } from '../../project/items.ts'
import type { FeedRouteItem, PlaceItem, RowKind } from '../../project/list.ts'
import type { Id } from '../../project/types.ts'
import { store } from '../../session.ts'
import { view } from '../../view.ts'
import { warnings } from '../warnings.ts'
import { Mark } from './Mark.tsx'

function NameEditor({ id, name, onDone }: { id: Id; name: string; onDone: (refocus: boolean) => void }) {
  const done = useRef(false)
  const finish = (value: string | null, refocus: boolean) => {
    if (done.current) return
    done.current = true
    // Its whole name may say more than what is shown here.
    if (value !== null && value !== name) store.edit('Rename', (draft) => rename(draft, id, value))
    view.set({ renaming: null })
    onDone(refocus)
  }
  return (
    <input
      className="row-input"
      aria-label="Name"
      defaultValue={name}
      autoFocus
      onFocus={(event) => event.target.select()}
      onBlur={(event) => finish(event.target.value, false)}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') finish(event.currentTarget.value, true)
        if (event.key === 'Escape') {
          event.preventDefault()
          finish(null, true)
        }
      }}
    />
  )
}

interface ListRowProps {
  id: Id
  kind: RowKind
  item: Item | FeedRouteItem | PlaceItem
  /** In place of its name, where part of that is above it. */
  label?: string | undefined
  selected: boolean
  hovered: boolean
  muted: boolean
  /** What the eye shows and undoes. Null for something that is never on the map. */
  hidden: boolean | null
  focusable: boolean
  editing: boolean
  /** A result whose figures are not those of what is chosen now. */
  stale: boolean
  /** Drawn as the target of a drag. */
  target: boolean
  member?: boolean
  folded?: boolean
  /** The rows under it. */
  children?: ReactNode
  onDone: (refocus: boolean) => void
}

/** One line of the list. */
export const ListRow = memo(function ListRow({ id, kind, item, label, selected, hovered, muted, hidden, focusable, editing, stale, target, member, folded, children, onDone }: ListRowProps) {
  const EyeIcon = hidden ? EyeOff : Eye
  const classes = ['row', 'item', member && 'row-member', selected && 'row-selected', hovered && 'row-hover', muted && 'row-muted', target && 'row-target']
  const group = useId()
  const shown = label ?? nameOf(item)
  return (
    <>
      {/* The rows under it sit beside it and are owned by it, so its name is its own text alone. */}
      <div
        role="treeitem"
        className={classes.filter(Boolean).join(' ')}
        data-id={id}
        aria-label={stale ? `${shown}, ${warnings.outOfDate.toLowerCase()}` : shown}
        aria-selected={selected}
        aria-expanded={folded === undefined ? undefined : !folded}
        aria-owns={children ? group : undefined}
        tabIndex={focusable ? 0 : -1}
      >
        <Mark kind={kind} item={item} folded={folded} />
        {'number' in item && ' '}
        {editing ? <NameEditor id={id} name={label ?? item.name} onDone={onDone} /> : <span className="row-name">{(label ?? item.name) || ('number' in item && item.number)}</span>}
        {stale && <span className="row-dot" title={warnings.outOfDate} />}
        {hidden !== null && <button type="button" className="eye" data-eye tabIndex={-1} data-on={hidden || undefined} aria-label={`${hidden ? 'Show' : 'Hide'} ${shown}`} title={hidden ? 'Show' : 'Hide'}>
          <EyeIcon size={14} strokeWidth={1.75} aria-hidden />
        </button>}
      </div>
      {children && (
        <div role="group" id={group}>
          {children}
        </div>
      )}
    </>
  )
})
