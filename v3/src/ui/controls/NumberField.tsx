import { useId } from 'react'
import type { KeyboardEvent } from 'react'
import { useDraft } from './editing.ts'
import type { Editing } from './editing.ts'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { readNumber, showNumber, stepNumber } from './number.ts'
import type { NumberRules } from './number.ts'
import { Field } from './Row.tsx'

interface NumberFieldProps extends Editing, NumberRules {
  label: string
  value: number | null | Mixed
  onChange: (value: number | null) => void
  unit?: string
  step?: number
  hideLabel?: boolean
  placeholder?: string
  /** Without commas, as years are written. */
  plain?: boolean
}

/** A number with an optional unit. Only valid numbers reach `onChange`. */
export function NumberField(props: NumberFieldProps) {
  const { label, value, onChange, unit, min, max, step, decimals, optional, hideLabel, placeholder, plain, ...editing } = props
  const id = useId()
  const unitId = useId()
  const draft = useDraft(value, editing)
  const rules = { min, max, decimals, optional }
  const { shown, typed } = draft
  const number = typeof shown === 'number' ? shown : null
  const text = typed ?? (number === null ? '' : plain ? String(number) : showNumber(number, decimals))
  const invalid = typed !== null && readNumber(typed, rules) === undefined

  const enter = (next: string) => {
    draft.setTyped(next)
    const read = readNumber(next, rules)
    if (read !== undefined && read !== (shown === MIXED ? undefined : shown)) draft.change(() => onChange(read))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') draft.finish()
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const current = typed === null ? number : (readNumber(typed, rules) ?? number)
      enter(String(stepNumber(current, event.key === 'ArrowUp' ? 1 : -1, step, rules)))
    } else if (event.key === 'Escape' && draft.escape()) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  return (
    <Field label={label} htmlFor={id} hideLabel={hideLabel}>
      <div className="c-box" data-invalid={invalid || undefined}>
        <input
          id={id}
          className="c-number"
          type="text"
          inputMode="decimal"
          value={text}
          placeholder={shown === MIXED ? 'Mixed' : placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={unit ? unitId : undefined}
          onChange={(event) => enter(event.target.value)}
          onBlur={draft.finish}
          onKeyDown={onKeyDown}
        />
        {unit && (
          <span id={unitId} className="c-unit" data-before={unit === '$' || undefined}>
            {unit}
          </span>
        )}
      </div>
    </Field>
  )
}
