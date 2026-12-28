// The browser's Back closes the panel that was opened last, and shows what is under it. The history has one entry for each
// open one, so that Forward and leaving the page work as anywhere else.
import { useEffect, useRef } from 'react'

const open: { close: () => void }[] = []
/** How many entries the history has for them, which is at first what a reload left. */
let entries = 0
/** The history goes back only after a moment, and says so with the same event as a click on Back. */
let isGoing = false

const kept = () => (history.state as { panels?: number } | null)?.panels ?? 0
function sync(): void {
  if (isGoing) return
  while (entries < open.length) history.pushState({ panels: ++entries }, '')
  if (entries === open.length) return
  isGoing = true
  history.go(open.length - entries)
  entries = open.length
}
// After all that closes and opens in the same step, since one often takes the place of another.
const plan = () => queueMicrotask(sync)

export function followBack(): void {
  entries = kept()
  addEventListener('popstate', () => {
    if (isGoing) {
      isGoing = false
      return sync()
    }
    entries = kept()
    if (entries > open.length) return sync()
    for (const { close } of open.slice(entries).reverse()) close()
  })
  sync()
}

/** While this is on the page and `isOpen`, Back calls `close`. */
export function useBack(close: () => void, isOpen = true): void {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!isOpen) return
    const one = { close: () => latest.current() }
    open.push(one)
    plan()
    return () => {
      open.splice(open.indexOf(one), 1)
      plan()
    }
  }, [isOpen])
}
