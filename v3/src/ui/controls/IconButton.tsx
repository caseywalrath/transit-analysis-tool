import type { LucideIcon } from 'lucide-react'
import type { Ref } from 'react'
import { useTooltip, withShortcut } from './Tooltip.tsx'

interface IconButtonProps {
  icon: LucideIcon
  label: string
  shortcut?: string
  pressed?: boolean
  /** Something waits behind it, which its label says too. */
  dot?: boolean
  disabled?: boolean
  onClick: () => void
  /** Set only on a button that opens a menu: whether it is open. */
  expanded?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** A button that is only an icon; its label names it and is its tooltip. */
export function IconButton({ icon: Icon, label, shortcut, pressed, dot, disabled, onClick, expanded, ref }: IconButtonProps) {
  const tooltip = useTooltip(withShortcut(label, shortcut))
  return (
    <button
      {...tooltip}
      ref={ref}
      type="button"
      className="c-icon-button"
      aria-label={label}
      aria-keyshortcuts={shortcut}
      aria-pressed={pressed}
      data-dot={dot || undefined}
      aria-haspopup={expanded === undefined ? undefined : 'menu'}
      aria-expanded={expanded}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={18} strokeWidth={1.75} aria-hidden />
    </button>
  )
}
