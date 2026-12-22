import type { KeyboardEvent } from 'react'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { nextIndex } from './roving.ts'
import { Row } from './Row.tsx'

interface ColorFieldProps {
  label: string
  colors: readonly { value: string; label: string }[]
  value: string | Mixed
  onChange: (value: string) => void
}

/** One of a few colors, as swatches. */
export function ColorField({ label, colors, value, onChange }: ColorFieldProps) {
  const chosen = colors.findIndex((color) => color.value === value)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const next = nextIndex(event.key, buttons.indexOf(event.target as HTMLButtonElement), colors.length)
    if (next === null) return
    event.preventDefault()
    buttons[next]!.focus()
    onChange(colors[next]!.value)
  }
  return (
    <Row label={label}>
      <div role="radiogroup" aria-label={label} className="c-swatches" onKeyDown={onKeyDown}>
        {colors.map((color, index) => (
          <button
            key={color.value}
            type="button"
            role="radio"
            className="c-swatch"
            aria-label={color.label}
            title={color.label}
            aria-checked={index === chosen}
            // With none checked, the first swatch still has to be reachable by Tab.
            tabIndex={index === Math.max(chosen, 0) ? 0 : -1}
            style={{ background: color.value }}
            onClick={() => onChange(color.value)}
          />
        ))}
      </div>
      {value === MIXED && <span className="c-swatches-mixed">Mixed</span>}
    </Row>
  )
}
