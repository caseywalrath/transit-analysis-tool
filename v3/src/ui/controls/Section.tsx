import { ChevronRight } from 'lucide-react'
import { useId, useState } from 'react'
import type { ReactNode, Ref } from 'react'

interface SectionProps {
  collapsed?: boolean
  title: string
  children: ReactNode
  actions?: ReactNode
  /** Of one that starts folded: what is in it, while it is. */
  summary?: string | undefined
  /** Only on one that can fold away: whether it is, and what its title does. */
  fold?: { isFolded: boolean; onToggle: () => void; ref?: Ref<HTMLButtonElement> }
}

/** A titled block of a panel. */
export function Section({ title, children, actions, fold, collapsed, summary }: SectionProps) {
  const id = useId()
  const [closed, setClosed] = useState(!!collapsed)
  if (collapsed !== undefined) fold = { isFolded: closed, onToggle: () => setClosed(!closed) }
  return (
    <section className="c-section" aria-labelledby={id}>
      <div className="c-section-head">
        <h3 id={id}>
          {fold ? (
            <button ref={fold.ref} type="button" className="c-section-fold" aria-expanded={!fold.isFolded} onClick={fold.onToggle}>
              <ChevronRight size={14} strokeWidth={1.75} aria-hidden />
              {title}
            </button>
          ) : title}
        </h3>
        {actions && !(collapsed !== undefined && closed) && <div className="c-section-actions">{actions}</div>}
      </div>
      {fold?.isFolded ? summary && <p className="c-section-summary">{summary}</p> : children}
    </section>
  )
}
