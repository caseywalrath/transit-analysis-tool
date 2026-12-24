import { Layers, Minus, Navigation2, Plus, Route } from 'lucide-react'
import { baseMapFor, baseMaps } from '../baseMaps.ts'
import { NETWORK_COLORS, type NetworkView } from '../project/mapInteraction.ts'
import { hasRoutes } from '../project/routes.ts'
import './network.css'
import { mapCommands, view } from '../view.ts'
import { IconButton } from './controls/IconButton.tsx'
import { MenuButton } from './controls/Menu.tsx'
import { useProject, useTheme, useView } from './hooks.ts'

const VIEWS: { value: NetworkView; label: string }[] = [
  { value: 'all', label: 'All routes' },
  { value: 'existing', label: 'Existing' },
  { value: 'proposed', label: 'Proposed' },
  { value: 'changes', label: 'Changes' },
]

function NetworkControl() {
  const network = useView((state) => state.network)
  const available = useProject(hasRoutes)
  if (!available) return null
  return (
    <div className="float map-network">
      <MenuButton icon={Route} label={VIEWS.find(({ value }) => network === value)!.label} items={VIEWS.map(({ value, label }) => ({
        label, checked: network === value, onSelect: () => view.set({ network: value, handle: null }),
      }))} />
      {network === 'changes' && (
        <div className="network-key">
          <span><i style={{ background: NETWORK_COLORS.existing }} />Removed</span>
          <span><i style={{ background: NETWORK_COLORS.proposed }} />Added</span>
          <span><i style={{ background: NETWORK_COLORS.both }} />Both</span>
        </div>
      )}
    </div>
  )
}

export function MapControls() {
  const theme = useTheme()
  const chosen = useView((current) => current.baseMap)
  const current = baseMapFor(chosen, theme)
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
        <MenuButton iconOnly icon={Layers} label="Base map" items={baseMaps().map(({ id, name }) => ({ label: name, checked: id === current.id, onSelect: () => view.set({ baseMap: id }) }))} />
      </div>
    </div>
  )
}
