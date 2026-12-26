import { Circle, Plus, Slash, Square, Type } from 'lucide-react'
import { addArea } from '../../areaState.ts'
import { setDrawSettings } from '../../drawSettings.ts'
import type { SectionId } from '../../project/list.ts'
import { view, type Tool } from '../../view.ts'
import { analyzeMenu } from '../actions.ts'
import { stopAdding } from '../add/adding.ts'
import { LAYER_CHOICES } from '../add/choices.ts'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton, type MenuItem } from '../controls/Menu.tsx'
import { useProject } from '../hooks.ts'

const start = (tool: Tool) => {
  stopAdding()
  view.set({ tool })
}
const drawLine = (transit: boolean) => {
  setDrawSettings({ transit })
  start('line')
}
const DRAWINGS: MenuItem[] = [
  { label: 'Point', icon: Circle, onSelect: () => start('point') },
  { label: 'Line', icon: Slash, onSelect: () => drawLine(false) },
  { label: 'Polygon', icon: Square, onSelect: () => start('polygon') },
  { label: 'Text', icon: Type, onSelect: () => start('text') },
]

/** The button beside a heading of the list, which adds something of its kind. */
export function AddTo({ section }: { section: SectionId }) {
  const project = useProject((current) => current)
  switch (section) {
    case 'studyAreas': return <IconButton icon={Plus} label="Add study area" onClick={addArea} />
    case 'results': return <MenuButton iconOnly icon={Plus} label="Add analysis" items={analyzeMenu(project)} />
    case 'transitRoutes': return <IconButton icon={Plus} label="Draw transit route" onClick={() => drawLine(true)} />
    case 'features': return <MenuButton iconOnly icon={Plus} label="Add feature" items={DRAWINGS} />
    case 'layers': return <MenuButton iconOnly icon={Plus} label="Add layer" items={LAYER_CHOICES} />
  }
}
