import { useLayoutEffect, useRef } from 'react'

export interface Box { x: number; y: number; width: number; height: number }
export interface Size { width: number; height: number }

const MARGIN = 4

const clamp = (value: number, most: number) => Math.max(MARGIN, Math.min(value, most))

/** Where a floating box goes: below the anchor and lined up with its start, flipped or pushed to stay in the window. */
export function place(anchor: Box, size: Size, view: Size): { x: number; y: number } {
  const gap = anchor.height ? MARGIN : 0
  const right = view.width - MARGIN - size.width
  const bottom = view.height - MARGIN - size.height
  const x = anchor.x > right ? anchor.x + anchor.width - size.width : anchor.x
  const below = anchor.y + anchor.height + gap
  const above = anchor.y - gap - size.height
  const y = below <= bottom ? below : above >= MARGIN ? above : bottom
  return { x: clamp(x, right), y: clamp(y, bottom) }
}

/** Beside the anchor and level with it, on the right where it fits. */
export function placeBeside(anchor: Box, size: Size, view: Size): { x: number; y: number } {
  const right = anchor.x + anchor.width + MARGIN
  return { x: right + size.width <= view.width - MARGIN ? right : clamp(anchor.x - MARGIN - size.width, right), y: clamp(anchor.y, view.height - MARGIN - size.height) }
}

/** Puts an element where `place` says, measured at its current size. */
export function moveTo(element: HTMLElement, anchor: Box, put = place): void {
  const view = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
  const { x, y } = put(anchor, { width: element.offsetWidth, height: element.offsetHeight }, view)
  element.style.left = `${x}px`
  element.style.top = `${y}px`
}

const contains = ({ x, y, width, height }: Box, px: number, py: number) => px >= x && px <= x + width && py >= y && py <= y + height

/**
 * Shows the referenced popover="manual" element in the top layer beside `at`, closes it on a press outside, and
 * hands focus back to where it was if focus is still inside when it goes away.
 */
export function useTopLayer(at: DOMRect | { x: number; y: number }, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const latest = useRef({ at, onClose })
  const anchor = (): Box => {
    const { at } = latest.current
    return 'width' in at ? at : { x: at.x, y: at.y, width: 0, height: 0 }
  }

  useLayoutEffect(() => {
    latest.current = { at, onClose }
    if (ref.current?.matches(':popover-open')) moveTo(ref.current, anchor())
  })

  useLayoutEffect(() => {
    const element = ref.current!
    origin.current = document.activeElement as HTMLElement | null
    element.showPopover()
    moveTo(element, anchor())
    const resized = new ResizeObserver(() => moveTo(element, anchor()))
    resized.observe(element)
    const press = (event: PointerEvent) => {
      const target = event.target as Element
      // One that opened over this asks about something in it.
      const dialog = target.closest('dialog')
      if (dialog && !dialog.contains(element)) return
      // A press on the anchor is left to the button there, which toggles; closing here would make it reopen.
      if (!element.contains(target) && !contains(anchor(), event.clientX, event.clientY)) latest.current.onClose()
    }
    document.addEventListener('pointerdown', press, true)
    return () => {
      resized.disconnect()
      document.removeEventListener('pointerdown', press, true)
      if (element.contains(document.activeElement)) origin.current?.focus()
    }
  }, [])

  return { ref, restoreFocus: () => origin.current?.focus() }
}
