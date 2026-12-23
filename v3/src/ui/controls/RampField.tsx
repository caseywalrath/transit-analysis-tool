import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Popover } from './Popover.tsx'
import { nextIndex } from './roving.ts'
import { Row } from './Row.tsx'

export interface Ramp { value: string; label: string; colors: readonly string[] }
interface RampFieldProps {
  label: string
  ramps: readonly Ramp[]
  value: string
  onChange: (value: string) => void
}

export const Strip = ({ colors }: { colors: readonly string[] }) => (
  <span className="c-ramp" aria-hidden>{colors.map((color, i) => <span key={i} style={{ background: color }} />)}</span>
)

/** One of the palettes, each drawn as its colors. */
export function RampField({ label, ramps, value, onChange }: RampFieldProps) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const chosen = Math.max(0, ramps.findIndex((ramp) => ramp.value === value))
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const next = nextIndex(event.key, all.indexOf(event.target as HTMLButtonElement), all.length)
    if (next === null) return
    event.preventDefault()
    all[next]!.focus()
    onChange(ramps[next]!.value)
  }
  return (
    <Row label={label} htmlFor={id}>
      <button
        ref={button}
        id={id}
        type="button"
        className="c-input c-ramp-button"
        aria-haspopup="dialog"
        aria-expanded={at !== null}
        title={ramps[chosen]!.label}
        onClick={() => {
          button.current!.focus()
          setAt(at ? null : button.current!.getBoundingClientRect())
        }}
      >
        <span className="sr-only">{ramps[chosen]!.label}</span>
        <Strip colors={ramps[chosen]!.colors} />
      </button>
      {at && (
        <Popover at={at} label={label} onClose={() => setAt(null)}>
          <div role="radiogroup" aria-label={label} className="c-ramps" onKeyDown={onKeyDown}>
            {ramps.map(({ value: own, label: name, colors }, i) => (
              <button key={own} type="button" role="radio" aria-checked={i === chosen} tabIndex={i === chosen ? 0 : -1} onClick={() => onChange(own)}>
                <span>{name}</span>
                <Strip colors={colors} />
              </button>
            ))}
          </div>
        </Popover>
      )}
    </Row>
  )
}
