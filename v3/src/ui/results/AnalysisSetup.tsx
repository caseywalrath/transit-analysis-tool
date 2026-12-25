// What a new analysis is about, chosen before it runs. It starts from what is selected, or from everything there is, and what is
// clicked on the map or in the list meanwhile is added.
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ANALYSES, isPlace, isPoint, isRoute, isStop } from '../../analyses/index.ts'
import { activeArea, areaState } from '../../areaState.ts'
import { keysChosen, openedFeed } from '../../feeds.ts'
import { hasTwoNetworks, isFeed } from '../../project/routes.ts'
import { isPath } from '../../project/shape.ts'
import { AREA_KINDS } from '../../project/studyAreas.ts'
import type { AnalysisKind, Id, NetworkChoice, Project, ResultOf, TimesMeasure } from '../../project/types.ts'
import { addResult, runResult } from '../../results.ts'
import { select } from '../../view.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Picker } from '../controls/Picker.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Value } from '../details/Value.tsx'
import { AROUND } from '../details/words.ts'
import { useProject, useView } from '../hooks.ts'
import { AreaField, NETWORK_CHOICES, setArea, useFeedOptions, withUsed, type Area } from './fields.tsx'
import { MEASURES } from './inputs.tsx'

/** Those that are about transit routes, and so can be about all of them. */
const OF_ROUTES: readonly AnalysisKind[] = ['coverage', 'equity', 'frequency', 'cost', 'ridership', 'stops', 'routeReach']
/** Those that map an area, or what is around some things. */
const OF_FIELD: readonly AnalysisKind[] = ['demand', 'times']
const LABELS: Partial<Record<AnalysisKind, string>> = { areaProfile: 'Around', reach: 'From', stops: 'Routes or stops', routeReach: 'Routes or lines' }
/** Until someone sets it. */
const MINUTES = 45

function fits(project: Project, kind: AnalysisKind, key: string): boolean {
  if (kind === 'reach' || kind === 'times') return isPoint(project, key)
  if (kind === 'stops' && isStop(project, key)) return true
  if (kind === 'routeReach' && isPath(project.features[key])) return true
  return OF_ROUTES.includes(kind) ? isRoute(project, key) : isPlace(project, key)
}
const together = (some: readonly string[], more: readonly string[]) => [...new Set([...some, ...more])]
const isPolygon = (project: Project, key: string) => project.features[key]?.type === 'polygon'

export function AnalysisSetup({ kind }: { kind: AnalysisKind }) {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const shapes = useView((current) => current.shapes)
  const isOfRoutes = OF_ROUTES.includes(kind)
  const isField = OF_FIELD.includes(kind)
  // The feeds that this waits for may be read after it opens, and then what was selected in them counts.
  const feeds = useFeedOptions({ withRoutes: kind !== 'reach' && kind !== 'times', withStops: !isOfRoutes || kind === 'stops' })
  const opened = useRef({ selected, shapes }).current
  const isReading = opened.selected.some((id) => { const layer = project.layers[id]; return isFeed(layer) && openedFeed(layer) === undefined })
  const begun = keysChosen(project, opened.selected, opened.shapes)
  const own = begun.filter((key) => fits(project, kind, key))
  const [firstArea] = useState(() => (begun.length === 1 && isPolygon(project, begun[0]!) ? begun[0]! : activeArea(project)))

  const usual = (): string[] | 'all' => {
    if (own.length) return own
    if (isOfRoutes) return isReading ? [] : 'all'
    if (kind === 'areaProfile' && firstArea) return [firstArea]
    return kind === 'areaProfile' || kind === 'reach' ? (ANALYSES[kind].start(project, []) as { inputs: { ids: string[] } } | null)?.inputs.ids ?? [] : []
  }
  // Null until someone changes it.
  const [changed, setChoice] = useState<string[] | 'all' | null>(null)
  const choice = changed ?? usual()
  const [area, setAreaId] = useState<Id | undefined>(firstArea)
  const places = begun.filter((key) => isPlace(project, key))
  const [chosenField, setField] = useState<Area | null>(null)
  const isAlone = begun.length === 1 && isPolygon(project, begun[0]!)
  const field: Area = chosenField ?? (places.length && !isAlone && !(kind === 'times' && own.length) ? { around: places } : firstArea ? { areaId: firstArea } : {})
  const [chosenMeasure, setMeasure] = useState<TimesMeasure | null>(null)
  const measure = chosenMeasure ?? (own.length > 1 ? 'between' : own.length ? 'to' : 'jobs')
  const [minutes, setMinutes] = useState<number | null>(MINUTES)
  const [network, setNetwork] = useState<NetworkChoice | 'proposed'>('proposed')
  const isBetween = kind === 'times' && measure === 'between'
  const hasField = isField && !isBetween
  const hasPicker = !isField || (kind === 'times' && measure !== 'jobs')

  const last = useRef({ selected, shapes })
  useEffect(() => {
    if (last.current.selected === selected && last.current.shapes === shapes) return
    last.current = { selected, shapes }
    const clicked = keysChosen(project, selected, shapes)
    const [only] = clicked
    if (clicked.length === 1 && isPolygon(project, only!) && (hasField || kind === 'coverage')) return kind === 'coverage' ? setAreaId(only) : setField({ areaId: only! })
    const more = clicked.filter((key) => fits(project, kind, key))
    // What it started with gives way to the first thing that someone points at, unless they had pointed at that as well.
    if (hasPicker && more.length) return setChoice(together(changed && changed !== 'all' ? changed : own, more))
    const near = clicked.filter((key) => isPlace(project, key))
    if (hasField && near.length) setField({ around: together(chosenField?.around ?? (own.length || isAlone ? [] : places), near) })
  }, [selected, shapes])

  const close = () => areaState.set({ setup: null })
  const isWhole = choice === 'all'
  const keys = isWhole ? [] : choice.filter((key) => fits(project, kind, key))
  const least = kind === 'times' ? { jobs: 0, to: 1, between: 2 }[measure] : isField || isWhole ? 0 : 1
  const canRun = keys.length >= least && (!hasField || field.around?.length !== 0) && (kind !== 'times' || measure !== 'jobs' || !!minutes)
  const start = () => {
    const id = isField
      ? addResult(kind, field.around ?? (field.areaId ? [field.areaId] : []), field.areaId ?? null, (inputs) => {
        if (hasField) setArea(inputs as Area, field)
        if (kind === 'times') {
          const own = inputs as ResultOf<'times'>['inputs']
          Object.assign(own, { measure, ids: measure === 'jobs' ? [] : keys, minutes: minutes ?? MINUTES })
          if (network !== 'proposed') own.transit.network = network
        }
      })
      : addResult(kind, keys, kind === 'coverage' ? area ?? null : null)
    if (!id) return
    close()
    select([id])
    runResult(id)
  }
  const label = kind === 'times' ? measure === 'to' ? 'To' : 'Places' : LABELS[kind] ?? 'Transit routes'
  return (
    <>
      <div className="details-head"><h2>{ANALYSES[kind].name}</h2><IconButton icon={X} label="Cancel analysis" onClick={close} /></div>
      <div className="details-body">
        <div className="c-section">
          {kind === 'times' && <SelectField label="Times" value={measure} options={MEASURES} onChange={setMeasure} />}
          {kind === 'coverage' && <AreaField inputs={area ? { areaId: area } : {}} none="Unbounded" onChange={(next) => setAreaId(next.areaId)} />}
          {hasPicker && <Picker label={label} sections={[...withUsed(project, (id) => fits(project, kind, id)), ...feeds]} chosen={choice} onChange={setChoice} />}
          {isOfRoutes && <Button kind={isWhole ? 'main' : 'plain'} onClick={() => setChoice('all')}>Entire network</Button>}
          {hasField && <AreaField label={kind === 'times' ? 'Origin area' : 'Area'} canBeNear inputs={field} none={AROUND} onChange={setField} />}
          {kind === 'times' && measure === 'jobs' && <AmountField label="Travel time limit" numberLabel="Within minutes" unit="min" min={5} max={90} from={15} to={90} step={5} decimals={0} value={minutes} onChange={setMinutes} />}
          {kind === 'times' && hasTwoNetworks(project) && <SelectField label="Network" value={network} options={NETWORK_CHOICES} onChange={setNetwork} />}
          {!AREA_KINDS.includes(kind) && kind !== 'reach' && <Value label="Area">Unbounded</Value>}
        </div>
        <div className="c-dialog-actions c-section">
          <Button onClick={close}>Cancel</Button>
          <Button kind="main" disabled={!canRun} onClick={start}>Run</Button>
        </div>
      </div>
    </>
  )
}
