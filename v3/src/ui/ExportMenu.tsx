import { Check, Download } from 'lucide-react'
import { useMemo } from 'react'
import { store } from '../session.ts'
import { asMenu, commandsIn } from './commands.ts'
import { MenuButton, type MenuItem } from './controls/Menu.tsx'
import { Progress } from './controls/Progress.tsx'
import { exporting, FORMATS, routesOut, saveAs, saveFeed } from './exporting.ts'
import { GtfsDialog } from './GtfsDialog.tsx'
import { useFeeds, useProject, useStore, useView } from './hooks.ts'
import { printing } from './print/printing.ts'
import { warnings } from './warnings.ts'

export function ExportMenu() {
  const chosen = useView((current) => current.selected)
  const shapes = useView((current) => current.shapes)
  const tableOpen = useView((current) => current.tableOpen)
  const project = useProject((current) => current)
  const { opened } = useFeeds()
  const { saving, failed, feedOpen } = useStore(exporting)
  const { failed: notPrinted } = useStore(printing)
  const items = useMemo((): MenuItem[] => {
    const commands = commandsIn(project, 'export')
    const first = commands.findIndex(({ id }) => id === `export.${FORMATS[0]!.format}`)
    return [...asMenu(commands.slice(0, first)), { heading: chosen.length ? 'Selected' : 'Features and transit routes' }, ...asMenu(commands.slice(first))]
  }, [project, chosen, shapes, tableOpen, opened])
  return (
    <>
      {(failed || notPrinted) && <span className="unsaved" role="status">{failed || warnings.exportFailed}</span>}
      <span className="export">
        <MenuButton label="Export" kind="quiet" icon={saving === 'done' ? Check : Download} items={items} />
        {saving === 'busy' && <Progress label="Exporting" share={null} />}
      </span>
      {feedOpen && <GtfsDialog routes={routesOut(store.get(), chosen)} onSave={(details, routes) => void saveAs(() => saveFeed(details, routes))} onClose={() => exporting.set({ feedOpen: false })} />}
    </>
  )
}
