import { useEffect, useRef, useState } from 'react'

const PAUSE_MS = 600
/** A date, as YYYY-MM-DD or nothing. Typing passes through other dates on the way, so it takes effect after a pause or on leaving. */
export function DateField({ id, value, min, max, onChange }: { id: string; value: string; min?: string; max?: string; onChange: (value: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pending = useRef<() => void>(() => {})
  const commit = () => {
    clearTimeout(timer.current)
    pending.current()
    pending.current = () => {}
  }
  // It can go away before its field can blur.
  useEffect(() => commit, [])
  return (
    <input
      id={id} type="date" className="c-input num" value={typed ?? value} min={min} max={max}
      onChange={({ target }) => {
        const next = target.value
        setTyped(next)
        clearTimeout(timer.current)
        pending.current = target.validity.valid ? () => { setTyped(null); if (next !== value) onChange(next) } : () => {}
        timer.current = setTimeout(commit, PAUSE_MS)
      }}
      onBlur={() => { commit(); setTyped(null) }}
      onKeyDown={(event) => { if (event.key === 'Enter') commit() }}
    />
  )
}
