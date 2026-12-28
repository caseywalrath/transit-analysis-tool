import { useLayoutEffect } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { useTopLayer } from './placement.ts'

interface PopoverProps {
  at: DOMRect
  onClose: () => void
  label: string
  children: ReactNode
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

/** Free content in the top layer beside something. */
export function Popover({ at, onClose, label, children }: PopoverProps) {
  const { ref } = useTopLayer(at, onClose)
  const focusable = () => [...ref.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.tabIndex >= 0)

  useLayoutEffect(() => {
    ;(ref.current!.querySelector<HTMLElement>('[data-focus]') ?? focusable()[0] ?? ref.current!).focus()
  }, [])

  const onKeyDown = (event: KeyboardEvent) => {
    // Tab moves between the contents and closes only when it would leave them.
    const leaving = event.key === 'Tab' && (focusable().at(event.shiftKey ? 0 : -1) ?? ref.current) === document.activeElement
    if (event.key !== 'Escape' && !leaving) return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }

  return (
    <div ref={ref} popover="manual" role="dialog" aria-label={label} tabIndex={-1} className="c-float c-popover" onKeyDown={onKeyDown}>
      {children}
    </div>
  )
}
