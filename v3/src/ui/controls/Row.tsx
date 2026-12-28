import { useEffect, useRef, type ReactNode } from 'react'
import { useTip } from './tips.ts'
import { useTooltip } from './Tooltip.tsx'

interface RowProps {
  label: string
  children: ReactNode
  htmlFor?: string
  /** The control is under the label, as wide as the panel. */
  isWide?: boolean
}

/** The standard details row: label at the left, control filling the rest. */
export function Row({ label, children, htmlFor, isWide }: RowProps) {
  const Label = htmlFor ? 'label' : 'span'
  const tip = useTip(label)
  const tooltip = useTooltip(tip)
  const control = useRef<HTMLDivElement>(null)
  // Read out with the control, since the label itself cannot be focused.
  useEffect(() => {
    const field = control.current!.querySelector('input, select, button, [role="radiogroup"]')
    if (tip) field?.setAttribute('aria-description', tip)
    else field?.removeAttribute('aria-description')
  }, [tip])
  return (
    <div className="c-row" data-wide={isWide || undefined}>
      <Label className="c-row-label" htmlFor={htmlFor} {...(tip && { ...tooltip, 'data-tip': '' })}>
        {label}
      </Label>
      <div ref={control} className="c-row-control">{children}</div>
    </div>
  )
}

/** A field in its Row, or alone with a label only screen readers get, unless it has one already. */
export function Field({ label, htmlFor, hideLabel, isLabeled, beside, children }: RowProps & { htmlFor: string; hideLabel?: boolean; isLabeled?: boolean; /** A button that belongs to it, in the same line. */ beside?: ReactNode }) {
  if (!hideLabel) return <Row label={label} htmlFor={htmlFor}>{beside ? <div className="c-beside">{children}{beside}</div> : children}</Row>
  return (
    <div className="c-field">
      {!isLabeled && <label className="sr-only" htmlFor={htmlFor}>
        {label}
      </label>}
      {children}
    </div>
  )
}
