import { Layers, Minus, Navigation2, Plus, Route } from 'lucide-react'
import { mapCommands } from '../view.ts'
import { asMenu, commandsIn } from './commands.ts'
import { IconButton } from './controls/IconButton.tsx'
import { MenuButton } from './controls/Menu.tsx'
import { useProject, useTheme, useView } from './hooks.ts'

function NetworkControl() {
  useView((state) => state.network)
  const views = commandsIn(useProject((project) => project), 'network')
  const chosen = views.find(({ checked }) => checked)
  return chosen && (
    <div className="float map-network">
      <MenuButton icon={Route} label={chosen.label} items={asMenu(views)} />
    </div>
  )
}

export function MapControls() {
  // The base map in use follows both.
  useTheme()
  useView((current) => current.baseMap)
  const project = useProject((current) => current)
  const bearing = useView((view) => view.bearing)
  const isTurned = useView((view) => Math.abs(view.bearing) >= 0.5 || view.pitch >= 0.5)
  return (
    <div className="map-controls">
      <NetworkControl />
      {isTurned && (
        <div className="float map-north" style={{ '--bearing': `${-bearing}deg` } as React.CSSProperties}>
          <IconButton icon={Navigation2} label="North up" onClick={() => mapCommands.send({ do: 'north' })} />
        </div>
      )}
      <div className="float map-zoom">
        <IconButton icon={Plus} label="Zoom in" onClick={() => mapCommands.send({ do: 'zoomIn' })} />
        <IconButton icon={Minus} label="Zoom out" onClick={() => mapCommands.send({ do: 'zoomOut' })} />
      </div>
      <div className="float">
        <MenuButton iconOnly icon={Layers} label="Base map" items={asMenu(commandsIn(project, 'baseMap'))} />
      </div>
    </div>
  )
}
