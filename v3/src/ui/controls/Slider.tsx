import { useId } from 'react'
import type { CSSProperties } from 'react'
import { useDraft } from './editing.ts'
import type { Editing } from './editing.ts'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { Field } from './Row.tsx'

interface SliderProps extends Editing {
  label: string
  value: number | Mixed
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  format?: (value: number) => string
  hideLabel?: boolean
}

/** A number chosen by dragging, with the value shown beside it. */
export function Slider({ label, value, min, max, step, onChange, format = String, hideLabel, ...editing }: SliderProps) {
  const id = useId()
  const draft = useDraft(value, editing)
  const position = draft.shown === MIXED ? min : draft.shown
  const filled = `${(100 * (position - min)) / (max - min || 1)}%`
  const text = draft.shown === MIXED ? 'Mixed' : format(draft.shown)
  return (
    <Field label={label} htmlFor={id} hideLabel={hideLabel}>
      <div className="c-slider">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={position}
          style={{ '--filled': filled } as CSSProperties}
          aria-valuetext={text}
          onChange={(event) => draft.change(() => onChange(Number(event.target.value)))}
          onPointerUp={draft.finish}
          onPointerCancel={draft.finish}
          onBlur={draft.finish}
          onKeyDown={(event) => {
            if (event.key === 'Enter') draft.finish()
            if (event.key === 'Escape' && draft.escape()) {
              event.preventDefault()
              event.stopPropagation()
            }
          }}
        />
        <span className="c-slider-value">{text}</span>
      </div>
    </Field>
  )
}
