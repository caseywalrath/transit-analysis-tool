import { useEffect, useRef } from 'react'
import type { FocusEvent, KeyboardEvent, PointerEvent } from 'react'
import { moveTo, placeBeside } from './placement.ts'

const DELAY_MS = 400

// One element and one timer for the whole page, so two tooltips can never show at once.
let owner: Element | null = null
let tip: HTMLDivElement | null = null
let timer: number | undefined

const onEscape = (event: globalThis.KeyboardEvent) => {
  if (event.key === 'Escape') hide()
}

function hide() {
  window.clearTimeout(timer)
  tip?.remove()
  tip = null
  owner = null
  document.removeEventListener('keydown', onEscape, true)
  document.removeEventListener('scroll', hide, true)
}

function show(trigger: Element, text: string, delay: number, beside: boolean) {
  hide()
  owner = trigger
  timer = window.setTimeout(() => {
    tip = document.createElement('div')
    tip.className = 'c-tooltip'
    tip.popover = 'manual'
    tip.role = 'tooltip'
    tip.ariaHidden = 'true'
    tip.textContent = text
    // Inside the trigger's dialog or themed area, so it takes the same color scheme and stacking.
    const host = trigger.closest('dialog, [data-theme]')
    ;(host && host !== document.documentElement ? host : document.body).append(tip)
    tip.showPopover()
    const { x, y, width, height } = trigger.getBoundingClientRect()
    if (beside) moveTo(tip, { x, y, width, height }, placeBeside)
    else moveTo(tip, { x: x + (width - tip.offsetWidth) / 2, y, width: tip.offsetWidth, height })
    document.addEventListener('keydown', onEscape, true)
    document.addEventListener('scroll', hide, true)
  }, delay)
}

/** A tooltip's words for a control with a keyboard shortcut. */
export const withShortcut = (label: string, shortcut?: string) => (shortcut ? `${label} (${shortcut})` : label)

/** Props to spread on a tooltip's trigger. No text means no tooltip. In a column, `beside` keeps the neighbors in sight. */
export function useTooltip(text: string | undefined, beside = false) {
  const trigger = useRef<Element | null>(null)
  useEffect(
    () => () => {
      if (trigger.current && trigger.current === owner) hide()
    },
    [],
  )
  const open = (element: Element, delay: number) => {
    trigger.current = element
    if (text) show(element, text, delay, beside)
  }
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'touch') open(event.currentTarget, DELAY_MS)
    },
    onPointerLeave: hide,
    onPointerDown: hide,
    onFocus: (event: FocusEvent) => {
      if (event.currentTarget.matches(':focus-visible')) open(event.currentTarget, 0)
    },
    onBlur: hide,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') hide()
    },
  }
}
