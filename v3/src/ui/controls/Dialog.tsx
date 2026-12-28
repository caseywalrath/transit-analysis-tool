import { ChevronLeft, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from './IconButton.tsx'

export interface DialogProps {
  title: string
  onClose: () => void
  children?: ReactNode
  actions?: ReactNode
  /** Where the details are, under the map for a table, or a small card over it for a question. */
  place?: 'side' | 'bottom' | 'card'
  /** Whether it covers something that comes back once it closes. */
  isOver?: boolean
}

/** A choice or an answer beside the map. The rest of the app stays in use. It is open for as long as it is mounted. */
export function Dialog({ title, onClose, children, actions, place = 'card', isOver }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const dialog = ref.current!
    const origin = document.activeElement as HTMLElement | null
    dialog.show()
    // Left alone, focus lands on the close button and its tooltip opens with the dialog.
    ;(dialog.querySelector<HTMLElement>('input, select, textarea') ?? dialog).focus()
    return () => {
      const isIn = dialog.contains(document.activeElement)
      dialog.close()
      // Someone who went on elsewhere is left there.
      if (isIn) origin?.focus()
    }
  }, [])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }
  return createPortal(
    <dialog ref={ref} className="c-dialog" data-place={place} tabIndex={-1} aria-labelledby={id} onKeyDown={onKeyDown}>
      <div className="c-dialog-head">
        {isOver && <IconButton icon={ChevronLeft} label="Back" onClick={onClose} />}
        <h2 id={id}>{title}</h2>
        {!isOver && <IconButton icon={X} label="Close" onClick={onClose} />}
      </div>
      {children}
      {actions && <div className="c-dialog-actions">{actions}</div>}
    </dialog>,
    document.body,
  )
}
