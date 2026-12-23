import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Field } from '../controls/Row.tsx'
import { parseTime, timeLabel } from './times.ts'

/** A time typed as text. It takes effect on Enter or on leaving; unreadable text goes back to what it was. */
export function TimeField({ label, hideLabel, value, onChange }: { label: string; hideLabel?: boolean; value: number; onChange: (minutes: number) => void }) {
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  const pending = useRef<() => void>(() => {})
  const commit = () => {
    pending.current = () => {}
    if (typed === null) return
    setTyped(null)
    const minutes = parseTime(typed, value)
    if (minutes !== null && minutes !== value) onChange(minutes)
  }
  useLayoutEffect(() => {
    pending.current = commit
  })
  // A popover closed by a press elsewhere goes away before its field can blur.
  useEffect(() => () => pending.current(), [])
  return (
    <Field label={label} htmlFor={id} hideLabel={hideLabel}>
      <input
        id={id}
        className="c-input num"
        type="text"
        value={typed ?? timeLabel(value)}
        onChange={(event) => setTyped(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          else if (event.key === 'Escape' && typed !== null) {
            event.preventDefault()
            event.stopPropagation()
            setTyped(null)
          }
        }}
      />
    </Field>
  )
}
