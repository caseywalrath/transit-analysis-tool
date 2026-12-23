import { useId } from 'react'
import type { Editing } from './editing.ts'
import type { Mixed } from './mixed.ts'
import { MIXED } from './mixed.ts'
import { NumberField } from './NumberField.tsx'
import { Row } from './Row.tsx'
import { Range } from './Slider.tsx'

interface AmountFieldProps extends Editing {
  label: string
  /** For the number itself. */
  numberLabel: string
  value: number | null | Mixed
  onChange: (value: number | null) => void
  /** What can be typed. */
  min: number
  max: number
  /** What can be dragged to: the usual amounts. */
  from: number
  to: number
  step: number
  decimals: number
  unit?: string
  children?: React.ReactNode
}

/** A number to drag over the usual amounts, or to type. `children` go under it. */
export function AmountField({ label, numberLabel, value, onChange, min, max, from, to, step, decimals, unit, children, ...editing }: AmountFieldProps) {
  const id = useId()
  return (
    <Row label={label} htmlFor={id}>
      <div className="c-amount">
        <Range id={id} value={value ?? MIXED} min={from} max={to} step={step} onChange={onChange} {...editing} />
        <NumberField label={numberLabel} hideLabel min={min} max={max} step={step} decimals={decimals} unit={unit} value={value} onChange={onChange} {...editing} />
        {children}
      </div>
    </Row>
  )
}
