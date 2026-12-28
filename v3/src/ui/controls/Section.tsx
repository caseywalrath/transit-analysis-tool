import { ChevronRight } from 'lucide-react'
import { createContext, useContext, useId, useState } from 'react'
import { readValue, writeValue } from '../../storage.ts'
import type { ReactNode, Ref } from 'react'

interface SectionProps {
  collapsed?: boolean
  title: string
  /** What a closed one is remembered by, where the title says what is chosen. */
  name?: string
  children: ReactNode
  actions?: ReactNode
  /** Of one that starts folded: what is in it, while it is. */
  summary?: string | undefined
  /** Only on one that can fold away: whether it is, and what its title does. */
  fold?: { isFolded: boolean; onToggle: () => void; ref?: Ref<HTMLButtonElement> }
}

/** Closed ones of a panel, by the name that they are kept under in this browser. */
const read = (of: string): string[] => JSON.parse(readValue(`closed:${of}`) ?? '[]') as string[]
/** Inside it, sections without a fold of their own can be closed too. They stay closed under this name, on every panel that has it. */
export const Folding = createContext<string | null>(null)
/** A titled block of a panel. */
export function Section({ title, name = title, children, actions, fold, collapsed, summary }: SectionProps) {
  const id = useId()
  const [closed, setClosed] = useState(!!collapsed)
  const folding = useContext(Folding)
  const [isShut, setIsShut] = useState(() => folding !== null && read(folding).includes(name))
  if (!fold && collapsed === undefined && folding !== null) {
    fold = { isFolded: isShut, onToggle: () => {
      const others = read(folding).filter((one) => one !== name)
      writeValue(`closed:${folding}`, JSON.stringify(isShut ? others : [...others, name]))
      setIsShut(!isShut)
    } }
  }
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
