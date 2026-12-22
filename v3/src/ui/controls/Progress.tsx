import { X } from 'lucide-react'
import { IconButton } from './IconButton.tsx'

interface ProgressProps {
  label: string
  /** 0 to 1, or null when the length of the work is unknown. */
  share: number | null
  onStop?: () => void
}

/** A thin bar on the thing being worked on. */
export function Progress({ label, share, onStop }: ProgressProps) {
  return (
    <div className="c-progress">
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={share === null ? undefined : Math.round(share * 100)} className="c-progress-track">
        {share === null ? <div className="c-progress-moving" /> : <div className="c-progress-fill" style={{ inlineSize: `${share * 100}%` }} />}
      </div>
      {onStop && <IconButton icon={X} label="Stop" onClick={onStop} />}
    </div>
  )
}
