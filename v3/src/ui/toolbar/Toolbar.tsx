import { MapPin, MousePointer2, Pentagon, Ruler, Slash, Type, Waypoints } from 'lucide-react'
import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Tool } from '../../view.ts'
import { chooseTool } from '../actions.ts'
import { nextIndex } from '../controls/roving.ts'
import { ToolButton } from '../controls/ToolButton.tsx'
import { useView } from '../hooks.ts'

const TOOLS: { tool: Tool; label: string; key: string; icon: typeof MapPin }[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { tool: 'point', label: 'Point', key: 'S', icon: MapPin },
  { tool: 'line', label: 'Line', key: 'L', icon: Slash },
  { tool: 'route', label: 'Route', key: 'R', icon: Waypoints },
  { tool: 'polygon', label: 'Polygon', key: 'P', icon: Pentagon },
  { tool: 'text', label: 'Text', key: 'T', icon: Type },
  { tool: 'measure', label: 'Measure', key: 'M', icon: Ruler },
]

/** The drawing tools, floating over the top of the map. One tab stop; arrows move within it. */
export function Toolbar() {
  const active = useView((current) => current.tool)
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
        <ToolButton key={tool} icon={icon} label={label} shortcut={key} pressed={tool === active} tabIndex={index === stop ? 0 : -1} onClick={() => chooseTool(tool)} />
      ))}
    </div>
  )
}
