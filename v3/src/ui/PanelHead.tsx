import { ChevronLeft, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useBack } from './back.ts'
import { IconButton } from './controls/IconButton.tsx'
import { useView } from './hooks.ts'

/** Whether something is selected, whose details come back once a panel over them closes. */
export const useIsOver = () => useView(({ selected }) => selected.length > 0)

/** The top of a panel that takes the place of the details. It goes back to them when there are any, and otherwise closes. */
export function PanelHead({ title, onClose, children }: { title: string; onClose: () => void; children?: ReactNode }) {
  const isOver = useIsOver()
  useBack(onClose)
  return (
    <div className="details-head" data-over={isOver || undefined}>
      {isOver && <IconButton icon={ChevronLeft} label="Back" onClick={onClose} />}
      <h2>{title}</h2>
      {!isOver && <IconButton icon={X} label="Close" onClick={onClose} />}
      {children}
    </div>
  )
}
