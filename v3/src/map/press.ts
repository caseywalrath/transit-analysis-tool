// Dragging on the map with a mouse or a finger. The map pans unless a tool takes the press.
import { Point, type LngLat as MapLngLat, type Map as LibreMap, type MapMouseEvent, type MapTouchEvent } from 'maplibre-gl'

export interface Press { point: Point; lngLat: MapLngLat; shift: boolean; alt: boolean; /** Or Cmd on a Mac. */ ctrl: boolean }
export interface Drag {
  /** Called once the pointer has moved a few pixels, and on every move after that. */
  move: (now: Press) => void
  end: () => void
  /** Escape, or the browser took the pointer away. */
  cancel: () => void
}
const SLACK = 3

/** `take` returns what to do with a press, or null to leave it to the map. A press that never moves stays a click. */
export function onPress(map: LibreMap, take: (press: Press) => Drag | null): () => void {
  let stop: (() => void) | null = null
  const begin = (event: MapMouseEvent | MapTouchEvent) => {
    const { originalEvent } = event
    if ('touches' in originalEvent ? originalEvent.touches.length > 1 : originalEvent.button !== 0) return
    const drag = take({ point: event.point, lngLat: event.lngLat, shift: originalEvent.shiftKey, alt: originalEvent.altKey, ctrl: originalEvent.ctrlKey || originalEvent.metaKey })
    if (!drag) return
    event.preventDefault()
    stop?.()
    let moving = false
    const abort = new AbortController()
    const listen = { signal: abort.signal, capture: true, passive: false }
    const finish = (how: 'end' | 'cancel') => {
      abort.abort()
      stop = null
      if (moving) drag[how]()
    }
    const move = (native: MouseEvent | TouchEvent) => {
      const at = 'touches' in native ? native.touches[0]! : native
      const { left, top } = map.getCanvasContainer().getBoundingClientRect()
      const point = new Point(at.clientX - left, at.clientY - top)
      if (!moving && point.dist(event.point) < SLACK) return
      moving = true
      native.preventDefault()
      drag.move({ point, lngLat: map.unproject(point), shift: native.shiftKey, alt: native.altKey, ctrl: native.ctrlKey || native.metaKey })
    }
    addEventListener('mousemove', move, listen)
    addEventListener('touchmove', move, listen)
    addEventListener('mouseup', () => finish('end'), listen)
    addEventListener('touchend', () => finish('end'), listen)
    addEventListener('touchcancel', () => finish('cancel'), listen)
    // The window's own. Pressing on the map also takes the focus from whatever had it, such as a row of the list.
    addEventListener('blur', ({ target }) => { if (target === window) finish('cancel') }, listen)
    addEventListener('keydown', (key) => {
      if (key.key !== 'Escape' || !moving) return
      key.preventDefault()
      key.stopPropagation()
      finish('cancel')
    }, listen)
    stop = () => finish('cancel')
  }
  map.on('mousedown', begin)
  map.on('touchstart', begin)
  return () => {
    stop?.()
    map.off('mousedown', begin)
    map.off('touchstart', begin)
  }
}
