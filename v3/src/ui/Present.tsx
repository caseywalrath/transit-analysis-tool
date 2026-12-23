// What stays around the map while presenting: a title, which way is north, and a way out that hides while nothing moves.
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { sourceLine } from '../legend.ts'
import { IconButton } from './controls/IconButton.tsx'
import { useProject, useView } from './hooks.ts'
import { stopPresenting } from './presenting.ts'

/** How long the way out stays after the last movement. */
const REST = 3000

export function Present() {
  const project = useProject((current) => current)
  const sources = sourceLine(project)
  const bearing = useView((view) => view.bearing)
  const [isAwake, setIsAwake] = useState(true)
  const exit = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const origin = document.activeElement as HTMLElement | null
    exit.current!.querySelector('button')!.focus({ preventScroll: true })
    let timer = 0
    const wake = () => {
      setIsAwake(true)
      clearTimeout(timer)
      timer = window.setTimeout(() => setIsAwake(false), REST)
    }
    wake()
    const heard = ['pointermove', 'pointerdown', 'keydown'] as const
    for (const event of heard) addEventListener(event, wake)
    return () => {
      for (const event of heard) removeEventListener(event, wake)
      clearTimeout(timer)
      // Once the header is back.
      requestAnimationFrame(() => origin?.focus())
    }
  }, [])
  return (
    <>
      <h1 className="present-title float">{project.name}</h1>
      <div ref={exit} className="present-exit float" data-rests={!isAwake || undefined}>
        <IconButton icon={X} label="Close" onClick={stopPresenting} />
      </div>
      {sources && <div className="present-sources">{sources}</div>}
      <svg className="present-north" style={{ rotate: `${-bearing}deg` }} width="28" height="44" viewBox="-14 -22 28 44" role="img" aria-label="North">
        <path d="M0 -5 6 14 0 10-6 14z" />
        <text y="-9" textAnchor="middle">N</text>
      </svg>
    </>
  )
}
