// The toolbar starts a draft. Only an explicit choice creates a project result.
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ANALYSES, isPlace, isPoint, isRoute, isStop } from '../../analyses/index.ts'
import { activeArea, areaState } from '../../areaState.ts'
import { keysChosen } from '../../feeds.ts'
import { isPath } from '../../project/shape.ts'
import type { AnalysisKind } from '../../project/types.ts'
import { addResult, runResult } from '../../results.ts'
import { select } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Picker } from '../controls/Picker.tsx'
import { useProject, useView } from '../hooks.ts'
import { AreaField, useFeedOptions, withUsed } from './fields.tsx'

export function AnalysisSetup({ kind }: { kind: AnalysisKind }) {
  const project = useProject(p => p)
  const selected = useView(v => v.selected)
  const shapes = useView(v => v.shapes)
  const [area, setArea] = useState(() => activeArea(project))
  const [choice, setChoice] = useState<string[] | 'all'>([])
  const network = ['coverage', 'equity', 'frequency', 'cost', 'ridership', 'stops', 'routeReach'].includes(kind)
  const extent = kind === 'coverage' || kind === 'times' || kind === 'demand'
  const eligible = (id: string) => {
    const feature = project.features[id]
    if (kind === 'reach') return isPoint(project, id)
    if (kind === 'stops' && isStop(project, id)) return true
    if (kind === 'routeReach' && isPath(feature)) return true
    return network ? isRoute(project, id) : isPlace(project, id)
  }
  const feeds = useFeedOptions({ withRoutes: kind !== 'reach', withStops: !network || kind === 'stops' })
  const sections = [...withUsed(project, eligible), ...feeds]
  useEffect(() => {
    const ids = keysChosen(project, selected, shapes)
    if (extent && ids.length === 1 && project.features[ids[0]!]?.type === 'polygon') {
      setArea(ids[0])
      setChoice([])
    } else setChoice(ids.filter(eligible))
  }, [selected, shapes])
  const close = () => areaState.set({ setup: null })
  const whole = choice === 'all'
  const keys = whole ? [] : choice
  const canUseArea = !network && kind !== 'reach' && !keys.length && !!area
  const start = () => {
    const id = addResult(kind, canUseArea ? [area!] : keys, area ?? null)
    if (!id) return
    close()
    select([id])
    runResult(id)
  }
  return <>
    <div className="details-head"><h2>{ANALYSES[kind].name}</h2><IconButton icon={X} label="Cancel analysis" onClick={close} /></div>
    <div className="details-body">
      <div className="c-section">
        {(extent || kind === 'areaProfile') && <AreaField inputs={{ areaId: area }} none={kind === 'coverage' ? 'Unbounded' : 'None'} onChange={next => { setArea(next.areaId); if (kind !== 'coverage') setChoice([]) }} />}
        <Picker label={network ? kind === 'stops' ? 'Routes or stops' : kind === 'routeReach' ? 'Routes or lines' : 'Transit routes' : kind === 'reach' ? 'From' : 'Features'} sections={sections} chosen={choice} onChange={setChoice} />
        {network && <Button kind={whole ? 'main' : 'plain'} onClick={() => setChoice(whole ? [] : 'all')}>Entire network</Button>}
      </div>
      <div className="c-dialog-actions c-section"><Button onClick={close}>Cancel</Button>
        <Button kind="main" disabled={!whole && !keys.length && !canUseArea} onClick={start}>Run</Button></div>
    </div>
  </>
}
