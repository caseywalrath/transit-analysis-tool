import { X } from 'lucide-react'
import { view } from '../../view.ts'
import { IconButton } from '../controls/IconButton.tsx'
import { CostSection } from './CostSection.tsx'
import { EquitySections } from './EquitySections.tsx'
import { StandardsSection } from './StandardsSection.tsx'
import { StudySections } from './StudySections.tsx'

/** What applies to the whole project. Every setting is always there, so that it can be found before it matters. */
export function SettingsPanel() {
  return (
    <>
      <div className="details-head">
        <h2>Settings</h2>
        <IconButton icon={X} label="Close" onClick={() => view.set({ settingsOpen: false })} />
      </div>
      <div className="details-body">
        <StudySections />
        <CostSection />
        <StandardsSection />
        <EquitySections />
      </div>
    </>
  )
}
