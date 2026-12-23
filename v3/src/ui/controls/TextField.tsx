import { useId } from 'react'
import type { KeyboardEvent } from 'react'
import { useDraft } from './editing.ts'
import type { Editing } from './editing.ts'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { Field } from './Row.tsx'

interface TextFieldProps extends Editing {
  label: string
  value: string | Mixed
  onChange: (value: string) => void
  placeholder?: string
  hideLabel?: boolean
  lines?: number
  /** Offered by the browser while typing. */
  suggestions?: readonly string[]
}

/** One line of text, or several when `lines` is more than 1. */
export function TextField({ label, value, onChange, placeholder, hideLabel, lines = 1, suggestions = [], ...editing }: TextFieldProps) {
  const id = useId()
  const draft = useDraft(value, editing)
  const props = {
    id,
    className: 'c-input',
    value: draft.typed ?? (draft.shown === MIXED ? '' : draft.shown),
    placeholder: draft.shown === MIXED ? 'Mixed' : placeholder,
    onChange: ({ target }: { target: { value: string } }) => {
      draft.setTyped(target.value)
      draft.change(() => onChange(target.value))
    },
    onBlur: draft.finish,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Enter' && lines === 1) draft.finish()
      if (event.key === 'Escape' && draft.escape()) {
        event.preventDefault()
        event.stopPropagation()
      }
    },
  }
  return (
    <Field label={label} htmlFor={id} hideLabel={hideLabel}>
      {lines > 1 ? <textarea {...props} rows={lines} /> : <input {...props} type="text" {...(suggestions.length && { list: `${id}-offered` })} />}
      {suggestions.length > 0 && <datalist id={`${id}-offered`}>{suggestions.map((one) => <option key={one} value={one} />)}</datalist>}
    </Field>
  )
}
