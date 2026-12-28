import { Circle, Plus, Slash, Square, Type } from 'lucide-react'
import type { SectionId } from '../../project/list.ts'
import { view, type Tool } from '../../view.ts'
import { analyzeMenu } from '../actions.ts'
import { stopAdding } from '../add/adding.ts'
import { asMenu, commandsIn, drawLine, drawPolygon, runCommand } from '../commands.ts'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton, type MenuItem } from '../controls/Menu.tsx'
import { useProject } from '../hooks.ts'

const start = (tool: Tool) => {
  stopAdding()
  view.set({ tool })
}
const DRAWINGS: MenuItem[] = [
  { label: 'Point', icon: Circle, onSelect: () => start('point') },
  { label: 'Line', icon: Slash, onSelect: () => drawLine(false) },
  { label: 'Polygon', icon: Square, onSelect: () => drawPolygon(false) },
  { label: 'Text', icon: Type, onSelect: () => start('text') },
]

/** The button beside a heading of the list, which adds something of its kind. */
export function AddTo({ section }: { section: SectionId }) {
  const project = useProject((current) => current)
  switch (section) {
    case 'studyAreas': return <IconButton icon={Plus} label="Add study area" onClick={() => runCommand('add.area')} />
    case 'results': return <MenuButton iconOnly icon={Plus} label="Add analysis" items={analyzeMenu(project)} />
    case 'transitRoutes': return <IconButton icon={Plus} label="Draw transit route" onClick={() => runCommand('draw.transit')} />
    case 'zones': return <IconButton icon={Plus} label="Draw microtransit zone" onClick={() => runCommand('draw.zone')} />
    case 'features': return <MenuButton iconOnly icon={Plus} label="Add feature" items={DRAWINGS} />
    case 'layers': return <MenuButton iconOnly icon={Plus} label="Add layer" items={asMenu(commandsIn(project, 'add').filter(({ id }) => id !== 'add.area'), { hasIcons: true })} />
  }
}
