import type { ReactNode } from 'react'

interface RowProps {
  label: string
  children: ReactNode
  htmlFor?: string
}

/** The standard details row: label at the left, control filling the rest. */
export function Row({ label, children, htmlFor }: RowProps) {
  const Label = htmlFor ? 'label' : 'span'
  return (
    <div className="c-row">
      <Label className="c-row-label" htmlFor={htmlFor}>
        {label}
      </Label>
      <div className="c-row-control">{children}</div>
    </div>
  )
}

/** A field in its Row, or alone with a label only screen readers get. */
export function Field({ label, htmlFor, hideLabel, children }: RowProps & { htmlFor: string; hideLabel?: boolean }) {
  if (!hideLabel) return <Row label={label} htmlFor={htmlFor}>{children}</Row>
  return (
    <div className="c-field">
      <label className="sr-only" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
    </div>
  )
}
