import { ChevronDown } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { Field } from './Row.tsx'

interface SelectFieldProps<T extends string> {
  label: string
  options: { value: T; label: string; disabled?: boolean }[]
  value: T | Mixed
  onChange: (value: T) => void
  hideLabel?: boolean
  /** Of a label elsewhere. */
  id?: string
  /** A button in the same line. */
  beside?: ReactNode
}

/** One choice from a list, as the browser's own select. */
export function SelectField<T extends string>({ label, options, value, onChange, hideLabel, id: given, beside }: SelectFieldProps<T>) {
  const own = useId()
  const id = given ?? own
  return (
    <Field label={label} htmlFor={id} hideLabel={hideLabel} isLabeled={!!given} beside={beside}>
      <div className="c-select">
        <select id={id} className="c-input" value={value === MIXED ? '' : value} onChange={(event) => onChange(event.target.value as T)}>
          {value === MIXED && (
            <option value="" disabled>
              Mixed
            </option>
          )}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} strokeWidth={1.75} aria-hidden />
      </div>
    </Field>
  )
}
