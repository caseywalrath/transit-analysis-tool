import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { IconButton } from './IconButton.tsx'

interface DialogProps {
  title: string
  onClose: () => void
  children?: ReactNode
  actions?: ReactNode
}

/** A modal dialog. It is open for as long as it is mounted. */
export function Dialog({ title, onClose, children, actions }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const dialog = ref.current!
    const origin = document.activeElement as HTMLElement | null
    dialog.showModal()
    // Left alone, focus lands on the close button and its tooltip opens with the dialog.
    ;(dialog.querySelector<HTMLElement>('input, select, textarea') ?? dialog).focus()
    return () => {
      dialog.close()
      origin?.focus()
    }
  }, [])

  return (
    <dialog ref={ref} className="c-dialog" tabIndex={-1} aria-labelledby={id} onClose={onClose}>
      <div className="c-dialog-head">
        <h2 id={id}>{title}</h2>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </div>
      {children}
      {actions && <div className="c-dialog-actions">{actions}</div>}
    </dialog>
  )
}
