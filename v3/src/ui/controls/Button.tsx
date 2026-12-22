import type { LucideIcon } from 'lucide-react'
import type { ReactNode, Ref } from 'react'

export type ButtonKind = 'main' | 'plain' | 'quiet' | 'danger'

interface ButtonProps {
  children: ReactNode
  kind?: ButtonKind
  icon?: LucideIcon
  disabled?: boolean
  onClick: () => void
  /** Set only on a button that opens a menu: whether it is open. */
  expanded?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** A button with words. */
export function Button({ children, kind = 'plain', icon: Icon, disabled, onClick, expanded, ref }: ButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={`c-button c-button-${kind}`}
      disabled={disabled}
      aria-haspopup={expanded === undefined ? undefined : 'menu'}
      aria-expanded={expanded}
      onClick={onClick}
    >
      {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden />}
      {children}
    </button>
  )
}
