import { view } from '../../view.ts'
import { PanelHead } from '../PanelHead.tsx'
import { AssumptionSection } from './AssumptionSection.tsx'
import { CostSection } from './CostSection.tsx'
import { EquitySections } from './EquitySections.tsx'
import { ParatransitSection } from './ParatransitSection.tsx'
import { StandardsSection } from './StandardsSection.tsx'
import { CensusSection, DayPartsSection, NearSettings, WalkingSection } from './StudySections.tsx'

/** What applies to the whole project. Every section is always there, so that it can be found before it matters. */
export function SettingsPanel() {
  return (
    <>
      <PanelHead title="Settings" onClose={() => view.set({ settingsOpen: false })} />
      <div className="details-body">
        <NearSettings />
        <WalkingSection />
        <AssumptionSection id="riding" />
        <DayPartsSection />
        <CensusSection />
        <AssumptionSection id="supported" />
        <AssumptionSection id="elasticity" />
        <CostSection />
        <StandardsSection />
        <EquitySections />
        <ParatransitSection />
        <AssumptionSection id="paratransitDemand" />
        <AssumptionSection id="zoneDemand" />
        <AssumptionSection id="zoneVehicles" />
        <AssumptionSection id="commingling" />
      </div>
    </>
  )
}
