// The small movements that CSS cannot do by itself. None says anything that is not also there without it, and none runs for people
// who ask their system for less motion.
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { store } from '../session.ts'

const QUICK = 180
const EASE = 'cubic-bezier(.2,.8,.2,1)'
const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Moves the highlight of a row of choices from the last one to this one. It is drawn by the ::before of the chosen button. */
export function useSlide(row: RefObject<HTMLElement | null>, chosen: string, value: unknown): void {
  const last = useRef<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const now = row.current?.querySelector<HTMLElement>(chosen)
    const before = last.current
    last.current = now ? { left: now.offsetLeft, width: now.offsetWidth } : null
    if (!now || !before || !now.offsetWidth || !before.width || isCalm()) return
    now.animate([{ transformOrigin: '0 0', transform: `translateX(${before.left - now.offsetLeft}px) scaleX(${before.width / now.offsetWidth})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: QUICK, easing: EASE, pseudoElement: '::before' })
  }, [value])
}

/** More rows than this change place at once. */
const MOST_ROWS = 60
/** Lets the rows of a list glide to their new places after `order` changes, and those that are new appear. */
export function useGlide(list: RefObject<HTMLElement | null>, order: unknown, within: string): void {
  const rows = () => [...list.current?.querySelectorAll<HTMLElement>('[data-id]') ?? []]
  // Read while the old rows are still on the page.
  const before = useMemo(() => ({ within, tops: new Map(rows().map((row) => [row.dataset.id!, row.offsetTop])) }), [order, within])
  const last = useRef(within)
  useLayoutEffect(() => {
    const isOther = last.current !== within
    last.current = within
    const now = rows()
    if (isOther || !before.tops.size || now.length > MOST_ROWS || isCalm()) return
    for (const row of now) {
      const top = before.tops.get(row.dataset.id!)
      if (top === undefined) row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: QUICK })
      else if (top !== row.offsetTop) row.animate([{ translate: `0 ${top - row.offsetTop}px` }, { translate: '0 0' }], { duration: QUICK, easing: EASE })
    }
  }, [before])
}

/** A figure by the words around it, so that the same one is found again after everything is drawn anew. */
function figuresIn(body: HTMLElement): Map<string, { element: HTMLElement; text: string }> {
  const found = new Map<string, { element: HTMLElement; text: string }>()
  for (const element of body.querySelectorAll<HTMLElement>('.num,.headline strong')) {
    const text = element.textContent ?? ''
    if (!/\d/.test(text)) continue
    const row = element.closest('tr,.headline,.c-row,.shade')
    const words = row?.querySelector('th,.c-row-label,span:not(.num)')?.textContent ?? ''
    const name = [element.closest('.c-section')?.querySelector('h3')?.textContent, words].join('|')
    let at = 0
    while (found.has(`${name}|${at}`)) at++
    found.set(`${name}|${at}`, { element, text })
  }
  return found
}
/** Lights up the figures that change, for a moment, once a drag or a spell of typing is over. Never one that was not there before. */
export function useChangedFigures(holder: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const body = holder.current
    if (!body || isCalm()) return
    const known = new Map([...figuresIn(body)].map(([name, { text }]) => [name, text]))
    let frame = 0
    const look = () => {
      frame = 0
      if (store.inGesture()) return
      for (const [name, { element, text }] of figuresIn(body)) {
        const was = known.get(name)
        known.set(name, text)
        if (was !== undefined && was !== text) element.animate([{ backgroundColor: 'var(--changed)' }, { backgroundColor: 'transparent' }], { duration: 700, easing: 'ease-out' })
      }
    }
    const soon = () => { frame ||= requestAnimationFrame(look) }
    const changes = new MutationObserver(soon)
    changes.observe(body, { childList: true, characterData: true, subtree: true })
    const stop = store.subscribe(soon)
    return () => { changes.disconnect(); stop(); cancelAnimationFrame(frame) }
  }, [])
}
