import { useId } from 'react'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { Row } from './Row.tsx'

interface SwitchProps {
  label: string
  checked: boolean | Mixed
  onChange: (checked: boolean) => void
}

/** An on or off setting. */
export function Switch({ label, checked, onChange }: SwitchProps) {
  const id = useId()
  const mixed = checked === MIXED
  return (
    <Row label={label} htmlFor={id}>
      <button
        id={id}
        type="button"
        role="switch"
        className="c-switch"
        aria-checked={checked === true}
        aria-describedby={mixed ? `${id}-mixed` : undefined}
        data-mixed={mixed || undefined}
        onClick={() => onChange(checked !== true)}
      />
      {/* A switch has no mixed state of its own, so it is said separately. */}
      {mixed && (
        <span id={`${id}-mixed`} className="sr-only">
          Mixed
        </span>
      )}
    </Row>
  )
}
