import { SquareDashedMousePointer } from 'lucide-react'
import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { view } from '../../view.ts'
import { chooseTool } from '../actions.ts'
import { TOOLS } from '../commands.ts'
import { nextIndex } from '../controls/roving.ts'
import { ToolButton } from '../controls/ToolButton.tsx'
import { useView } from '../hooks.ts'

/** The drawing tools, floating over the top of the map. One tab stop; arrows move within it. */
export function Toolbar() {
  const active = useView((current) => current.tool)
  const boxing = useView((current) => current.boxing)
  const [focused, setFocused] = useState<number | null>(null)
  const stop = focused ?? TOOLS.findIndex(({ tool }) => tool === active)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const next = nextIndex(event.key, buttons.indexOf(event.target as HTMLButtonElement), buttons.length)
    if (next === null) return
    event.preventDefault()
    setFocused(next)
    buttons[next]!.focus()
  }

  return (
    <div
      role="toolbar"
      aria-label="Tools"
      className="toolbar"
      onKeyDown={onKeyDown}
      // Tab comes back to the tool in use.
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null) }}
    >
      {TOOLS.map(({ tool, label, key, icon }, index) => (
        <ToolButton key={tool} icon={tool === 'select' && boxing ? SquareDashedMousePointer : icon} label={label} shortcut={key} pressed={tool === active} tabIndex={index === stop ? 0 : -1} onClick={() => { chooseTool(tool); view.set({ picking: tool === 'select' && !view.get().picking }) }} />
      ))}
    </div>
  )
}
