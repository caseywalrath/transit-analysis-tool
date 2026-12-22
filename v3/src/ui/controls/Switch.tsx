import { useId } from 'react'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { Row } from './Row.tsx'
import { useTooltip, withShortcut } from './Tooltip.tsx'

interface SwitchProps {
  label: string
  checked: boolean | Mixed
  shortcut?: string
  onChange: (checked: boolean) => void
}

/** An on or off setting. */
export function Switch({ label, checked, shortcut, onChange }: SwitchProps) {
  const id = useId()
  const tooltip = useTooltip(shortcut && withShortcut(label, shortcut))
  const mixed = checked === MIXED
  return (
    <Row label={label} htmlFor={id}>
      <button
        {...tooltip}
        id={id}
        type="button"
        role="switch"
        className="c-switch"
        aria-checked={checked === true}
        aria-keyshortcuts={shortcut}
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
