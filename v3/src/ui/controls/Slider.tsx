import { useId } from 'react'
import type { CSSProperties, ReactNode } from 'react'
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

interface RangeProps extends Omit<SliderProps, 'label' | 'hideLabel'> { id: string; children?: (text: string) => ReactNode }
/** Only the part to drag. A value outside is at its nearest end. */
export function Range({ id, value, min, max, step, onChange, format = String, children, ...editing }: RangeProps) {
  const draft = useDraft(value, editing)
  const position = draft.shown === MIXED ? min : Math.min(max, Math.max(min, draft.shown))
  const filled = `${(100 * (position - min)) / (max - min || 1)}%`
  const text = draft.shown === MIXED ? 'Mixed' : format(draft.shown)
  return (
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
      {children?.(text)}
    </div>
  )
}

/** A number chosen by dragging, with the value shown beside it. */
export function Slider({ label, hideLabel, ...range }: SliderProps) {
  const id = useId()
  return (
    <Field label={label} htmlFor={id} hideLabel={hideLabel}>
      <Range id={id} {...range}>{(text) => <span className="c-slider-value">{text}</span>}</Range>
    </Field>
  )
}
