import { Layers, Minus, Plus } from 'lucide-react'
import { baseMapFor, baseMaps } from '../baseMaps.ts'
import { mapCommands, view } from '../view.ts'
import { IconButton } from './controls/IconButton.tsx'
import { MenuButton } from './controls/Menu.tsx'
import { useTheme, useView } from './hooks.ts'

export function MapControls() {
  const theme = useTheme()
  const chosen = useView((current) => current.baseMap)
  const current = baseMapFor(chosen, theme)
  return (
    <div className="map-controls">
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
