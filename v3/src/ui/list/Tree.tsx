import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { isDrawn } from '../../analyses/looks.ts'
import { moveItems } from '../../project/arrange.ts'
import { sections as sectionsOf, type Row, type SectionId } from '../../project/list.ts'
import type { Id, Result } from '../../project/types.ts'
import { store } from '../../session.ts'
import { readValue, writeValue } from '../../storage.ts'
import { select, toggleSelected, view } from '../../view.ts'
import { startRename, toggleHidden, leaveDrawing } from '../actions.ts'
import { useProject, useResults, useView } from '../hooks.ts'
import { visibility } from '../visibility.ts'
import { ListRow } from './ListRow.tsx'
import { dropAt, idsOf, movingWith, stepMove, visibleRows, type Drop, type VisibleRow } from './moves.ts'

const TITLES: Record<SectionId, string> = { results: 'Results', transitRoutes: 'Transit routes', features: 'Features', layers: 'Layers' }
/** How close to the list's top or bottom a drag starts scrolling it. */
const EDGE = 28

const readFolded = (projectId: Id): ReadonlySet<Id> => new Set(JSON.parse(readValue(`folded:${projectId}`) ?? '[]') as Id[])

const move = (ids: readonly Id[], to: { before: Id | null; groupId?: Id }) => store.edit('Move', (draft) => moveItems(draft, ids, to))

/** The id of the row an event happened in. */
const idAt = (target: EventTarget | null): Id | null => (target as Element | null)?.closest<HTMLElement>('[data-id]')?.dataset.id ?? null

/** The project's things as a tree, one tab stop. */
export function Tree() {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const hover = useView((current) => current.hover)
  const renaming = useView((current) => current.renaming)
  const { stale, working } = useResults()
  const sections = useMemo(() => sectionsOf(project), [project])
  const [folded, setFolded] = useState(() => readFolded(project.id))
  const rows = useMemo(() => visibleRows(sections, folded), [sections, folded])
  const chosen = useMemo(() => new Set(selected), [selected])
  const [cursor, setCursor] = useState<Id | null>(null)
  const [drop, setDrop] = useState<(Drop & { top: number }) | null>(null)
  const tree = useRef<HTMLDivElement>(null)
  const anchor = useRef<Id | null>(null)
  /** The selection the list itself last made, which needs no scrolling to. */
  const own = useRef(selected)
  const dragged = useRef(false)
  const stopDrag = useRef<() => void>(null)

  const find = (id: Id | null): VisibleRow | undefined => rows.find(({ row }) => row.id === id)
  const tabStop = find(cursor)?.row.id ?? rows[0]?.row.id
  const element = (id: Id) => tree.current!.querySelector<HTMLElement>(`[data-id="${id}"]`)
  const focus = (id: Id) => {
    setCursor(id)
    element(id)?.focus()
  }
  const choose = (ids: readonly Id[]) => {
    leaveDrawing()
    select(ids)
    own.current = view.get().selected
  }

  const fold = (id: Id, close: boolean) => {
    const next = new Set(folded)
    if (close) next.add(id)
    else next.delete(id)
    setFolded(next)
    writeValue(`folded:${project.id}`, JSON.stringify([...next]))
  }

  useEffect(() => {
    if (selected === own.current) return
    own.current = selected
    const first = selected.find((id) => find(id))
    if (!first) return
    setCursor(first)
    element(first)?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  // A thing to be renamed has to be on screen.
  useEffect(() => {
    if (!renaming) return
    const group = sections.flatMap((section) => section.rows).find((row) => row.members?.some(({ id }) => id === renaming))
    if (group && folded.has(group.id)) fold(group.id, false)
  }, [renaming])

  useEffect(() => () => stopDrag.current?.(), [])

  const extendTo = (row: Row) => {
    const from = rows.findIndex((shown) => shown.row.id === anchor.current)
    const to = rows.findIndex((shown) => shown.row.id === row.id)
    const range = from < 0 ? [rows[to]!] : rows.slice(Math.min(from, to), Math.max(from, to) + 1)
    choose([...new Set(range.flatMap((shown) => idsOf(shown.row)))])
  }

  const onClick = (event: MouseEvent) => {
    if (dragged.current) return
    const target = event.target as Element
    const shown = find(idAt(target))
    if (!shown || target.closest('input')) return
    const { row } = shown
    if (target.closest('[data-eye]')) return toggleHidden([row.id])
    focus(row.id)
    if (target.closest('[data-fold]')) return fold(row.id, !folded.has(row.id))
    if (event.shiftKey) return extendTo(row)
    anchor.current = row.id
    if (event.ctrlKey || event.metaKey) {
      leaveDrawing()
      toggleSelected(idsOf(row))
      own.current = view.get().selected
    } else choose(idsOf(row))
  }

  const onDoubleClick = (event: MouseEvent) => {
    const target = event.target as Element
    const id = idAt(target)
    if (id && !target.closest('[data-fold], [data-eye], input')) view.set({ renaming: id })
  }

  const onContextMenu = (event: MouseEvent) => {
    const shown = find(idAt(event.target))
    if (!shown || (event.target as Element).closest('input')) return
    event.preventDefault()
    const ids = idsOf(shown.row)
    if (!ids.every((id) => chosen.has(id))) choose(ids)
    // The keyboard's menu key reports no useful point.
    const box = element(shown.row.id)!.getBoundingClientRect()
    view.set({ menu: event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : { x: box.left + 24, y: box.bottom } })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const at = rows.findIndex(({ row }) => row.id === idAt(event.target))
    const shown = rows[at]
    if (!shown || event.ctrlKey || event.metaKey) return
    const { row, parent } = shown
    const { key } = event
    const go = (index: number) => {
      const next = rows[index]
      if (next) focus(next.row.id)
    }
    if (event.altKey) {
      if (key !== 'ArrowUp' && key !== 'ArrowDown') return
      const ids = movingWith(rows, row.id, chosen)
      const to = stepMove(project, sections, rows, ids, key === 'ArrowUp' ? -1 : 1)
      if (to) {
        move(ids, to)
        requestAnimationFrame(() => element(row.id)?.focus())
      }
    } else if (key === 'ArrowUp') go(at - 1)
    else if (key === 'ArrowDown') go(at + 1)
    else if (key === 'Home') go(0)
    else if (key === 'End') go(rows.length - 1)
    else if (key === 'ArrowRight') {
      if (row.members && folded.has(row.id)) fold(row.id, false)
      else if (row.members) go(at + 1)
    } else if (key === 'ArrowLeft') {
      if (row.members && !folded.has(row.id)) fold(row.id, true)
      else if (parent) focus(parent.id)
    } else if (key === ' ') {
      anchor.current = row.id
      leaveDrawing()
      toggleSelected(idsOf(row))
      own.current = view.get().selected
    } else if (key === 'Enter') {
      anchor.current = row.id
      choose(idsOf(row))
    } else if (key === 'F2') startRename(row.id)
    else return
    event.preventDefault()
  }

  const onPointerDown = (event: PointerEvent) => {
    dragged.current = false
    const target = event.target as Element
    const id = idAt(target)
    if (!id || event.button !== 0 || event.pointerType === 'touch' || target.closest('input, [data-eye], [data-fold]')) return
    const scroller = tree.current!.parentElement!
    const start = { x: event.clientX, y: event.clientY }
    let pointer = start
    let ids: Id[] | null = null
    let found: Drop | null = null
    let scrolling = 0

    const aim = () => {
      const under = document.elementFromPoint(pointer.x, pointer.y)
      const over = under && tree.current!.contains(under) ? idAt(under) : null
      const box = over ? element(over)!.getBoundingClientRect() : null
      found = over && box ? dropAt(project, sections, rows, ids!, over, (pointer.y - box.top) / box.height) : null
      if (!found) return setDrop(null)
      const row = element(found.line.id)!.getBoundingClientRect()
      setDrop({ ...found, top: (found.line.edge === 'top' ? row.top : row.bottom) - tree.current!.getBoundingClientRect().top })
    }
    const scroll = () => {
      const { top, bottom } = scroller.getBoundingClientRect()
      const by = pointer.y < top + EDGE ? -8 : pointer.y > bottom - EDGE ? 8 : 0
      if (!by) return
      scroller.scrollTop += by
      aim()
    }
    const onMove = (moved: globalThis.PointerEvent) => {
      pointer = { x: moved.clientX, y: moved.clientY }
      if (!ids) {
        if (Math.hypot(pointer.x - start.x, pointer.y - start.y) < 4) return
        ids = movingWith(rows, id, chosen)
        dragged.current = true
        scrolling = window.setInterval(scroll, 30)
      }
      aim()
    }
    const stop = () => {
      window.clearInterval(scrolling)
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', stop)
      removeEventListener('keydown', onEscape, true)
      stopDrag.current = null
      setDrop(null)
    }
    const onUp = () => {
      if (ids && found) move(ids, found)
      stop()
    }
    const onEscape = (pressed: globalThis.KeyboardEvent) => {
      if (pressed.key !== 'Escape' || !ids) return
      pressed.preventDefault()
      pressed.stopPropagation()
      stop()
    }
    addEventListener('pointermove', onMove)
    addEventListener('pointerup', onUp)
    addEventListener('pointercancel', stop)
    addEventListener('keydown', onEscape, true)
    stopDrag.current = stop
  }

  const onPointerOver = (event: PointerEvent) => {
    const shown = find(idAt(event.target))
    view.set({ hover: shown && shown.row.kind !== 'group' ? shown.row.id : null })
    // A tooltip only for a name that is cut off.
    const name = (event.target as Element).closest<HTMLElement>('.row-name')
    if (name) name.title = name.scrollWidth > name.clientWidth ? name.textContent! : ''
  }

  const done = useRef((id: Id, refocus: boolean) => {
    // Not when a name is being edited again by then, or taking the focus would end that.
    if (refocus) requestAnimationFrame(() => { if (!view.get().renaming) tree.current?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus() })
  }).current
  // One function for every row, so that unchanged rows are not drawn again.
  const onDone = useRef((refocus: boolean) => {
    const id = idAt(document.activeElement)
    if (id) done(id, refocus)
  }).current

  const render = (row: Row, parent?: Row) => {
    const members = row.members
    const closed = members && folded.has(row.id)
    return (
      <ListRow
        key={row.id}
        id={row.id}
        kind={row.kind}
        item={row.item}
        selected={members ? members.every(({ id }) => chosen.has(id)) : chosen.has(row.id)}
        hovered={hover === row.id}
        hidden={row.kind === 'result' && !isDrawn(row.item as Result) ? null : visibility(project, [row.id]).hidden}
        muted={!!row.item.hidden || !!parent?.item.hidden}
        focusable={tabStop === row.id}
        editing={renaming === row.id}
        stale={stale.has(row.id) && working !== row.id}
        target={drop?.groupId === row.id}
        member={!!parent}
        folded={closed}
        onDone={onDone}
      >
        {members && !closed ? members.map((member) => render(member, row)) : undefined}
      </ListRow>
    )
  }

  if (!sections.length) return null
  return (
    <div
      ref={tree}
      role="tree"
      aria-label="Project"
      aria-multiselectable="true"
      className="tree"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerOver={onPointerOver}
      onPointerLeave={() => view.set({ hover: null })}
    >
      {sections.map(({ id, rows: top }) => (
        <div key={id} role="group" aria-label={TITLES[id]} className="tree-section">
          <div className="heading" aria-hidden>
            {TITLES[id]}
          </div>
          {top.map((row) => render(row))}
        </div>
      ))}
      {drop && <div className={drop.groupId ? 'drop-line drop-line-in' : 'drop-line'} style={{ top: drop.top }} />}
    </div>
  )
}
