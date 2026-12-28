// A dialog in the place of the details, for as long as nothing else is asked for there.
import { useEffect, useRef } from 'react'
import type { Id } from '../project/types.ts'
import { view } from '../view.ts'
import { useBack } from './back.ts'
import { useIsOver } from './PanelHead.tsx'
import { stopAdding } from './add/adding.ts'
import { Dialog, type DialogProps } from './controls/Dialog.tsx'
import { useAdding } from './add/AddPanel.tsx'

interface SidePanelProps extends DialogProps {
  /** What may be selected on the map or in the list without closing it. */
  allows?: (selected: readonly Id[]) => boolean
}
export function SidePanel({ allows, ...props }: SidePanelProps) {
  const latest = useRef({ close: props.onClose, allows })
  latest.current = { close: props.onClose, allows }
  const isAdding = useAdding(({ step }) => step !== 'closed')
  const wasAdding = useRef(isAdding)
  useEffect(() => {
    if (!isAdding) wasAdding.current = false
    else if (wasAdding.current) stopAdding()
    else latest.current.close()
  }, [isAdding])
  useEffect(() => {
    const was = view.get()
    return view.subscribe(() => {
      const now = view.get()
      const isElsewhere = now.selected !== was.selected && !latest.current.allows?.(now.selected)
      if (isElsewhere || now.tool !== was.tool || now.presenting || (now.settingsOpen && !was.settingsOpen) || (now.linkOpen && !was.linkOpen)) latest.current.close()
    })
  }, [])
  useBack(props.onClose)
  return <Dialog place="side" isOver={useIsOver()} {...props} />
}
