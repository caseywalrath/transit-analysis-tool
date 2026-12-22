import { CircleAlert, TriangleAlert, X } from 'lucide-react'
import { Button } from './Button.tsx'
import { IconButton } from './IconButton.tsx'

interface NoticeProps {
  kind: 'warn' | 'error'
  text: string
  action?: { label: string; onClick: () => void }
  onDismiss?: () => void
}

/** A one-line warning or failure, with the action that fixes it if there is one. */
export function Notice({ kind, text, action, onDismiss }: NoticeProps) {
  const Icon = kind === 'warn' ? TriangleAlert : CircleAlert
  return (
    <div className={`c-notice c-notice-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      <Icon size={16} strokeWidth={1.75} aria-hidden />
      <span className="c-notice-text">{text}</span>
      {action && (
        <Button kind="quiet" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
      {onDismiss && <IconButton icon={X} label="Dismiss" onClick={onDismiss} />}
    </div>
  )
}
