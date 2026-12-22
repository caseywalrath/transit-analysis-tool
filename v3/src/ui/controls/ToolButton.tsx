import type { LucideIcon } from 'lucide-react'
import { useTooltip, withShortcut } from './Tooltip.tsx'

interface ToolButtonProps {
  icon: LucideIcon
  label: string
  shortcut?: string
  pressed?: boolean
  onClick: () => void
}

/** A drawing tool: an icon with its word underneath. */
export function ToolButton({ icon: Icon, label, shortcut, pressed, onClick }: ToolButtonProps) {
  // The word is already visible, so a tooltip only earns its place by adding the shortcut.
  const tooltip = useTooltip(shortcut && withShortcut(label, shortcut))
  return (
    <button {...tooltip} type="button" className="c-tool-button" aria-keyshortcuts={shortcut} aria-pressed={pressed} onClick={onClick}>
      <Icon size={18} strokeWidth={1.75} aria-hidden />
      <span>{label}</span>
    </button>
  )
}
