import { useLayoutEffect, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { readValue, removeValue, writeValue } from '../storage.ts'

const [USUAL, LEAST, MOST] = [340, 320, 900]
/** The map keeps at least this share of the window. */
const FOR_MAP = 0.4
const limited = (width: number) => Math.round(Math.max(LEAST, Math.min(width, MOST, Math.max(USUAL, innerWidth * (1 - FOR_MAP)))))

/** The width of the panels on the right, kept between visits. */
export function usePanelWidth() {
  const [width, setWidth] = useState(() => Number(readValue('panelWidth')) || USUAL)
  useLayoutEffect(() => {
    const { style } = document.documentElement
    if (width === USUAL) style.removeProperty('--right')
    else style.setProperty('--right', `max(${LEAST}px, min(${width}px, ${100 * (1 - FOR_MAP)}vw))`)
  }, [width])
  return [width, (next: number) => {
    const own = limited(next)
    if (own === USUAL) removeValue('panelWidth')
    else writeValue('panelWidth', String(own))
    setWidth(own)
  }] as const
}

/** The left edge of the panels. Dragging sets their width, and a double-click brings back the usual one. */
export function PanelResize({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button) return
    event.preventDefault()
    const handle = event.currentTarget
    const start = { x: event.clientX, width: limited(width) }
    handle.setPointerCapture(event.pointerId)
    handle.onpointermove = (moved) => onResize(start.width + start.x - moved.clientX)
    handle.onlostpointercapture = () => { handle.onpointermove = null }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? 20 : event.key === 'ArrowRight' ? -20 : 0
    if (!step && event.key !== 'Home') return
    event.preventDefault()
    onResize(step ? width + step : USUAL)
  }
  return (
    <div
      role="separator" aria-orientation="vertical" aria-label="Panel width" aria-valuenow={width} aria-valuemin={LEAST} aria-valuemax={MOST} tabIndex={0}
      className="panel-resize" onPointerDown={onPointerDown} onDoubleClick={() => onResize(USUAL)} onKeyDown={onKeyDown}
    />
  )
}
