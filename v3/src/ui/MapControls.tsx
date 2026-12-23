import { Layers, Minus, Navigation2, Plus } from 'lucide-react'
import { baseMapFor, baseMaps } from '../baseMaps.ts'
import { mapCommands, view } from '../view.ts'
import { IconButton } from './controls/IconButton.tsx'
import { MenuButton } from './controls/Menu.tsx'
import { useTheme, useView } from './hooks.ts'

export function MapControls() {
  const theme = useTheme()
  const chosen = useView((current) => current.baseMap)
  const current = baseMapFor(chosen, theme)
  const bearing = useView((view) => view.bearing)
  const isTurned = useView((view) => Math.abs(view.bearing) >= 0.5 || view.pitch >= 0.5)
  return (
    <div className="map-controls">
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
        <MenuButton iconOnly icon={Layers} label="Base map" items={baseMaps().map(({ id, name }) => ({ label: name, checked: id === current.id, onSelect: () => view.set({ baseMap: id }) }))} />
      </div>
    </div>
  )
}
