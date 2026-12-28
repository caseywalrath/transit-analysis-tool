import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { useGlide } from '../motion.ts'
import { isDrawn } from '../../analyses/looks.ts'
import { moveItems } from '../../project/arrange.ts'
import { isPart, sections as sectionsOf, type FeedRouteItem, type Row, type SectionId } from '../../project/list.ts'
import { isFeed } from '../../project/routes.ts'
import type { Id, Result } from '../../project/types.ts'
import { shortName } from '../../resultNames.ts'
import { store } from '../../session.ts'
import { readValue, writeValue } from '../../storage.ts'
import { mapCommands, select, toggleSelected, view } from '../../view.ts'
import { startRename, toggleHidden, leaveDrawing } from '../actions.ts'
import { toggleFeedRoutes, togglePlaces } from '../feedActions.ts'
import { useAllFeeds, useFeeds, useProject, useReads, useResults, useView } from '../hooks.ts'
import { visibility } from '../visibility.ts'
import { partsChosen, placeOf, withParts } from './feedRows.ts'
import { AddTo } from './AddTo.tsx'
import { ListRow } from './ListRow.tsx'
import { dropAt, idsOf, movingWith, stepMove, visibleRows, type Drop, type VisibleRow } from './moves.ts'

const TITLES: Record<SectionId, string> = { studyAreas: 'Study areas', results: 'Analyses', transitRoutes: 'Transit routes', zones: 'Microtransit zones', features: 'Features', layers: 'Layers' }
/** How close to the list's top or bottom a drag starts scrolling it. */
const EDGE = 28

/** Groups that are closed and layers that are open: a layer starts closed. */
const readFolded = (projectId: Id): ReadonlySet<Id> => new Set(JSON.parse(readValue(`folded:${projectId}`) ?? '[]') as Id[])

const move = (ids: readonly Id[], to: { before: Id | null; groupId?: Id }) => store.edit('Move', (draft) => moveItems(draft, ids, to))

/** The id of the row an event happened in. */
const idAt = (target: EventTarget | null): Id | null => (target as Element | null)?.closest<HTMLElement>('[data-id]')?.dataset.id ?? null

/** The project's things under their headings. Its rows are one tab stop. */
export function Tree() {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const shapes = useView((current) => current.shapes)
  const hover = useView((current) => current.hover)
  const renaming = useView((current) => current.renaming)
  const { stale, kept, working } = useResults()
  useAllFeeds()
  const { opened } = useFeeds()
  const read = useReads()
  const sections = useMemo(() => withParts(project, sectionsOf(project)), [project, opened, read])
  const [changed, setChanged] = useState(() => readFolded(project.id))
  const folded = useMemo(() => new Set(sections.flatMap((section) => section.rows).filter(({ id, kind, members }) => members && changed.has(id) === (kind !== 'layer')).map(({ id }) => id)), [sections, changed])
  const rows = useMemo(() => visibleRows(sections, folded), [sections, folded])
  /** Of a layer, its chosen parts too, by key. */
  const chosen = useMemo(() => new Set([...selected, ...(selected.length === 1 ? partsChosen(project, selected[0]!, shapes) : [])]), [selected, shapes, project.layers, opened, read])
  const [cursor, setCursor] = useState<Id | null>(null)
  const [drop, setDrop] = useState<(Drop & { top: number }) | null>(null)
  const tree = useRef<HTMLDivElement>(null)
  const anchor = useRef<Id | null>(null)
  /** The selection the list itself last made, which needs no scrolling to. */
  const own = useRef({ selected, shapes })
  const dragged = useRef(false)
  const stopDrag = useRef<() => void>(null)

  const find = (id: Id | null): VisibleRow | undefined => rows.find(({ row }) => row.id === id)
  const tabStop = find(cursor)?.row.id ?? rows[0]?.row.id
  const element = (id: Id) => tree.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
  const focus = (id: Id) => {
    setCursor(id)
    element(id)?.focus()
  }
  const choose = (ids: readonly Id[], places?: readonly number[]) => {
    leaveDrawing()
    select(ids, places)
    own.current = view.get()
  }
  /** The parts of one layer, or everything else. */
  const chooseRows = (picked: readonly Row[]) => {
    const places = picked.flatMap((row) => placeOf(project, row.id) ?? [])
    if (places[0]) choose([places[0].layer.id], places.filter(({ layer }) => layer === places[0]!.layer).flatMap((place) => place.shapes))
    else choose([...new Set(picked.flatMap(idsOf))])
  }
  const toggle = (row: Row) => {
    const place = placeOf(project, row.id)
    if (!place) {
      const ids = idsOf(row)
      const now = view.get()
      // The layer itself is not chosen while only parts of it are.
      if (now.shapes.length && ids[0] === now.selected[0]) return choose(ids)
      leaveDrawing()
      toggleSelected(ids)
      own.current = view.get()
      return
    }
    const now = selected.length === 1 && selected[0] === place.layer.id ? shapes : []
    choose([place.layer.id], place.shapes.every((shape) => now.includes(shape)) ? now.filter((shape) => !place.shapes.includes(shape)) : [...new Set([...now, ...place.shapes])])
  }

  const fold = (id: Id) => {
    const next = new Set(changed)
    if (!next.delete(id)) next.add(id)
    setChanged(next)
    writeValue(`folded:${project.id}`, JSON.stringify([...next]))
  }

  useEffect(() => {
    if (selected === own.current.selected && shapes === own.current.shapes) return
    own.current = { selected, shapes }
    const area = sections.find(s => s.id === 'studyAreas')?.rows.find(row => folded.has(row.id) && row.members?.some(member => chosen.has(member.id)))
    if (area) fold(area.id)
    const first = [...chosen].reverse().find((id) => find(id))
    if (!first) return
    setCursor(first)
    element(first)?.scrollIntoView({ block: 'nearest' })
  }, [selected, shapes])

  // A thing to be renamed has to be on screen.
  useEffect(() => {
    if (!renaming) return
    const group = sections.flatMap((section) => section.rows).find((row) => row.members?.some(({ id }) => id === renaming))
    if (group && folded.has(group.id)) fold(group.id)
  }, [renaming])

  useEffect(() => () => stopDrag.current?.(), [])

  const extendTo = (row: Row) => {
    const from = rows.findIndex((shown) => shown.row.id === anchor.current)
    const to = rows.findIndex((shown) => shown.row.id === row.id)
    const range = from < 0 ? [rows[to]!] : rows.slice(Math.min(from, to), Math.max(from, to) + 1)
    // Not both the parts of a layer and what is around them.
    chooseRows(range.map((shown) => shown.row).filter(({ kind }) => isPart(kind) === isPart(row.kind)))
  }

  const onClick = (event: MouseEvent) => {
    if (dragged.current) return
    const target = event.target as Element
    const shown = find(idAt(target))
    if (!shown || target.closest('input')) return
    const { row } = shown
    if (target.closest('[data-eye]')) {
      const place = placeOf(project, row.id)
      return place ? (isFeed(place.layer) ? toggleFeedRoutes : togglePlaces)(place.layer.id, [place.part], !row.item.hidden) : toggleHidden([row.id])
    }
    focus(row.id)
    if (target.closest('[data-fold]')) return fold(row.id)
    if (event.shiftKey) return extendTo(row)
    anchor.current = row.id
    if (event.ctrlKey || event.metaKey) toggle(row)
    else chooseRows([row])
  }

  const onDoubleClick = (event: MouseEvent) => {
    const target = event.target as Element
    const id = idAt(target)
    // Its first click selected it, or all of a group.
    if (id && !target.closest('[data-fold], [data-eye], input')) mapCommands.send({ do: 'fit', ids: view.get().selected })
  }

  const onContextMenu = (event: MouseEvent) => {
    const shown = find(idAt(event.target))
    if (!shown || (event.target as Element).closest('input')) return
    event.preventDefault()
    if (!idsOf(shown.row).every((id) => chosen.has(id))) chooseRows([shown.row])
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
      const to = ids.length > 0 && stepMove(project, sections, rows, ids, key === 'ArrowUp' ? -1 : 1)
      if (to) {
        move(ids, to)
        requestAnimationFrame(() => element(row.id)?.focus())
      }
    } else if (key === 'ArrowUp') go(at - 1)
    else if (key === 'ArrowDown') go(at + 1)
    else if (key === 'Home') go(0)
    else if (key === 'End') go(rows.length - 1)
    else if (key === 'ArrowRight') {
      if (row.members && folded.has(row.id)) fold(row.id)
      else if (row.members) go(at + 1)
    } else if (key === 'ArrowLeft') {
      if (row.members && !folded.has(row.id)) fold(row.id)
      else if (parent) focus(parent.id)
    } else if (key === ' ') {
      anchor.current = row.id
      toggle(row)
    } else if (key === 'Enter') {
      anchor.current = row.id
      chooseRows([row])
    } else if (key === 'F2' && !isPart(row.kind)) startRename(row.id)
    else return
    event.preventDefault()
  }

  const onPointerDown = (event: PointerEvent) => {
    dragged.current = false
    const target = event.target as Element
    const id = idAt(target)
    if (!id || isPart(find(id)?.row.kind ?? 'group') || event.button !== 0 || event.pointerType === 'touch' || target.closest('input, [data-eye], [data-fold]')) return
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
    view.set({ hover: shown && shown.row.kind !== 'group' && !isPart(shown.row.kind) ? shown.row.id : null })
    // A tooltip only for a name that is cut off.
    const name = (event.target as Element).closest<HTMLElement>('.row-name')
    if (name) name.title = name.scrollWidth > name.clientWidth ? name.textContent! : ''
  }

  const done = useRef((id: Id, refocus: boolean) => {
    // Not when a name is being edited again by then, or taking the focus would end that.
    if (refocus) requestAnimationFrame(() => { if (!view.get().renaming) tree.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus() })
  }).current
  // One function for every row, so that unchanged rows are not drawn again.
  const onDone = useRef((refocus: boolean) => {
    const id = idAt(document.activeElement)
    if (id) done(id, refocus)
  }).current

  const render = (row: Row, parent?: Row) => {
    const { members, item } = row
    const closed = members && folded.has(row.id)
    const route = row.kind === 'feedRoute' ? item as FeedRouteItem : null
    const isMemberChosen = members?.some(({ id }) => chosen.has(id))
    return (
      <ListRow
        key={row.id}
        id={row.id}
        kind={row.kind}
        item={item}
        label={parent && row.kind === 'result' ? shortName(project, item as Result) : undefined}
        // An open feed leaves it to the ones that are chosen.
        selected={row.kind === 'group' ? members!.every(({ id }) => chosen.has(id)) : chosen.has(row.id) && (closed || !isMemberChosen)}
        hovered={hover === row.id}
        hidden={route ? (route.isReplaced ? null : route.hidden) : row.kind === 'place' ? !!item.hidden : row.kind === 'result' && !isDrawn(item as Result) ? null : visibility(project, [row.id]).hidden}
        muted={!!item.hidden || !!route?.isReplaced || !!parent?.item.hidden}
        focusable={tabStop === row.id}
        editing={renaming === row.id}
        stale={(stale.has(row.id) && working !== row.id) || kept.has(row.id)}
        target={drop?.groupId === row.id}
        member={!!parent}
        folded={closed}
        onDone={onDone}
      >
        {members && !closed ? members.map((member) => render(member, row)) : undefined}
      </ListRow>
    )
  }

  useGlide(tree, project.order, project.id)
  return (
    <div
      ref={tree}
      role="group"
      aria-label="Project"
      className="tree"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerOver={onPointerOver}
      onPointerLeave={() => view.set({ hover: null })}
    >
      {/* Few projects have microtransit zones. */}
      {sections.filter(({ id, rows: own }) => id !== 'zones' || own.length).map(({ id, rows: top }) => (
        <div key={id} className={top.length ? 'tree-section' : 'tree-section tree-empty'}>
          <div className="heading">
            <span aria-hidden={top.length > 0}>{TITLES[id]}</span>
            <AddTo section={id} />
          </div>
          {/* Only rows can be in a tree, so each section has its own below its heading. The arrow keys go through them all. */}
          {top.length > 0 && <div role="tree" aria-label={TITLES[id]} aria-multiselectable="true">{top.map((row) => render(row))}</div>}
        </div>
      ))}
      {drop && <div className={drop.groupId ? 'drop-line drop-line-in' : 'drop-line'} style={{ top: drop.top }} />}
    </div>
  )
}
