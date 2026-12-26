import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Button } from './Button.tsx'
import type { ButtonKind } from './Button.tsx'
import { IconButton } from './IconButton.tsx'
import { useTopLayer } from './placement.ts'
import { nextIndex } from './roving.ts'
import { useTooltip } from './Tooltip.tsx'

export type MenuItem =
  | ({ label: string; icon?: LucideIcon; shortcut?: string; danger?: boolean; checked?: boolean; disabled?: boolean; /** Shown on hover. */ about?: string; preview?: (active: boolean) => void } & ({ choices: MenuItem[]; onSelect?: never } | { choices?: never; onSelect: () => void }))
  | { heading: string }
  | 'line'

interface MenuProps {
  items: MenuItem[]
  at: DOMRect | { x: number; y: number }
  onClose: () => void
  label: string
}

/** A menu in the top layer, at a point or beside a button. */
export function Menu({ items, at, onClose, label }: MenuProps) {
  const { ref, restoreFocus } = useTopLayer(at, onClose)
  const [page, setPage] = useState<number | null>(null)
  const parent = page === null ? null : items[page]
  const child = parent && parent !== 'line' && 'label' in parent && parent.choices ? parent : null
  const shown: MenuItem[] = child ? [{ label: child.label, icon: ChevronLeft, onSelect: () => setPage(null) }, 'line', ...child.choices!] : items
  const marked = shown.some((item) => item !== 'line' && 'label' in item && (item.icon !== undefined || item.checked !== undefined))
  const choices = () => [...ref.current!.querySelectorAll<HTMLButtonElement>('button')]

  useLayoutEffect(() => {
    const all = choices()
    const first = all.find((button) => button.ariaChecked === 'true') ?? all.find((button) => button.ariaDisabled !== 'true')
    ;(first ?? ref.current!).focus()
  }, [page])

  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event
    if (key === 'ArrowLeft' && child) {
      event.preventDefault()
      event.stopPropagation()
      setPage(null)
      return
    }
    if (key === 'Escape' || key === 'Tab') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    const all = choices()
    const index = all.indexOf(document.activeElement as HTMLButtonElement)
    let next: HTMLButtonElement | undefined
    if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
      next = all[nextIndex(key, index, all.length)!]
    } else if (key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const after = [...all.slice(index + 1), ...all.slice(0, index + 1)]
      next = after.find((button) => button.dataset.label!.toLowerCase().startsWith(key.toLowerCase()))
    } else return
    event.preventDefault()
    event.stopPropagation()
    next?.focus()
  }

  return (
    <div ref={ref} popover="manual" role="menu" aria-label={label} tabIndex={-1} className="c-float c-menu" onKeyDown={onKeyDown}>
      {shown.map((item, index) => {
        if (item === 'line') return <div key={index} role="separator" className="c-menu-line" />
        if ('heading' in item) {
          return (
            <div key={index} role="presentation" className="c-menu-heading">
              {item.heading}
            </div>
          )
        }
        return <Item key={String(page) + ':' + index} item={item} marked={marked} onChoose={() => {
          if (child && index === 0) return setPage(null)
          if (item.choices) return setPage(index)
          // Focus goes back first, so whatever the choice opens returns it to the right place.
          restoreFocus()
          item.onSelect()
          onClose()
        }} />
      })}
    </div>
  )
}

/** One that cannot be chosen now can still be reached, to find out what it is. */
function Item({ item, marked, onChoose }: { item: Extract<MenuItem, { label: string }>; marked: boolean; onChoose: () => void }) {
  const { label, icon, shortcut, danger, checked, disabled, about } = item
  const tooltip = useTooltip(about, true)
  useLayoutEffect(() => () => item.preview?.(false), [])
  const Icon = checked ? Check : icon
  return (
    <button
      {...tooltip}
      onFocus={(event) => { tooltip.onFocus(event); item.preview?.(true) }}
      onBlur={() => { tooltip.onBlur(); item.preview?.(false) }}
      onPointerEnter={(event) => { tooltip.onPointerEnter(event); item.preview?.(true) }}
      onPointerLeave={() => { tooltip.onPointerLeave(); item.preview?.(false) }}
      aria-haspopup={item.choices ? 'menu' : undefined}
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={checked}
      aria-keyshortcuts={shortcut}
      aria-disabled={disabled || undefined}
      aria-description={about}
      tabIndex={-1}
      className={danger ? 'c-menu-item c-menu-danger' : 'c-menu-item'}
      data-label={label}
      onClick={disabled ? undefined : onChoose}
    >
      {marked && <span className="c-menu-mark">{Icon && <Icon size={16} strokeWidth={1.75} aria-hidden />}</span>}
      <span className="c-menu-label">{label}</span>
      {item.choices && <ChevronRight size={14} aria-hidden />}
      {shortcut && (
        <span className="c-menu-shortcut" aria-hidden>
          {shortcut}
        </span>
      )}
    </button>
  )
}

type MenuButtonProps = { label: string; items: MenuItem[]; kind?: ButtonKind } & ({ iconOnly: true; icon: LucideIcon } | { iconOnly?: false; icon?: LucideIcon }) & { onOpen?: () => void }

/** A button that opens a menu below itself. */
export function MenuButton(props: MenuButtonProps) {
  const { label, items, kind } = props
  const button = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const toggle = () => {
    // Not every browser focuses a clicked button, and the menu returns focus to whatever had it.
    button.current!.focus()
    if (!at) props.onOpen?.()
    setAt(at ? null : button.current!.getBoundingClientRect())
  }
  return (
    <>
      {props.iconOnly ? (
        <IconButton ref={button} icon={props.icon} label={label} expanded={at !== null} onClick={toggle} />
      ) : (
        <Button ref={button} icon={props.icon} kind={kind} expanded={at !== null} onClick={toggle}>
          {label}
        </Button>
      )}
      {at && <Menu items={items} at={at} label={label} onClose={() => setAt(null)} />}
    </>
  )
}
