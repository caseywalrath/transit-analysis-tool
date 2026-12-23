import { ChevronRight } from 'lucide-react'
import { useId } from 'react'
import type { ReactNode, Ref } from 'react'

interface SectionProps {
  title: string
  children: ReactNode
  actions?: ReactNode
  /** Only on one that can fold away: whether it is, and what its title does. */
  fold?: { isFolded: boolean; onToggle: () => void; ref?: Ref<HTMLButtonElement> }
}

/** A titled block of a panel. */
export function Section({ title, children, actions, fold }: SectionProps) {
  const id = useId()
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
        {actions && <div className="c-section-actions">{actions}</div>}
      </div>
      {!fold?.isFolded && children}
    </section>
  )
}
