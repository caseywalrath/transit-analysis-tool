import { CircleAlert, TriangleAlert, X } from 'lucide-react'
import { Button } from './Button.tsx'
import { IconButton } from './IconButton.tsx'

interface NoticeProps {
  kind: 'warn' | 'error'
  text: string
  action?: { label: string; onClick: () => void }
  /** Several ways to fix it. */
  actions?: readonly { label: string; onClick: () => void }[]
  onDismiss?: () => void
}

/** A one-line warning or failure, with what fixes it if anything does. */
export function Notice({ kind, text, action, actions = action ? [action] : [], onDismiss }: NoticeProps) {
  const Icon = kind === 'warn' ? TriangleAlert : CircleAlert
  return (
    <div className={`c-notice c-notice-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      <Icon size={16} strokeWidth={1.75} aria-hidden />
      <span className="c-notice-text">{text}</span>
      {actions.map(({ label, onClick }) => <Button key={label} kind="quiet" onClick={onClick}>{label}</Button>)}
      {onDismiss && <IconButton icon={X} label="Dismiss" onClick={onDismiss} />}
    </div>
  )
}
