import { useId } from 'react'
import type { ReactNode } from 'react'

interface SectionProps {
  title: string
  children: ReactNode
  actions?: ReactNode
}

/** A titled block of a panel. */
export function Section({ title, children, actions }: SectionProps) {
  const id = useId()
  return (
    <section className="c-section" aria-labelledby={id}>
      <div className="c-section-head">
        <h3 id={id}>{title}</h3>
        {actions && <div className="c-section-actions">{actions}</div>}
      </div>
      {children}
    </section>
  )
}
