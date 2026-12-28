// What a new analysis is about, for those that would have to guess it. Any other runs at once, from what is selected.
// What is clicked on the map or in the list meanwhile is added.
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ANALYSES, isPlace, isPoint } from '../../analyses/index.ts'
import { activeArea, areaState, type SetUp } from '../../areaState.ts'
import { keysChosen } from '../../feeds.ts'
import { hasRoutes, hasTwoNetworks } from '../../project/routes.ts'
import { microtransitZones } from '../../project/microtransit.ts'
import { mostMinutes, setTravel, TRAVELS, travelOf } from '../../project/travelshed.ts'
import type { NetworkChoice, Project, ReachResult, ResultOf, TimesMeasure } from '../../project/types.ts'
import { addResult, runResult, usualInputs } from '../../results.ts'
import { select } from '../../view.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Picker } from '../controls/Picker.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { TipsContext } from '../controls/tips.ts'
import { resultTips } from '../tips.ts'
import { useBack } from '../back.ts'
import { AROUND } from '../details/words.ts'
import { useProject, useView } from '../hooks.ts'
import { warnings } from '../warnings.ts'
import { AreaField, NETWORK_CHOICES, setArea, useFeedOptions, withUsed, type Area } from './fields.tsx'
import { MEASURES, MinutesFields } from './inputs.tsx'
import { ZoneField } from './MicrotransitInputs.tsx'
import { leaveSetup } from './setupDraft.ts'

/** Until someone sets it. */
const MINUTES = 45
const together = (some: readonly string[], more: readonly string[]) => [...new Set([...some, ...more])]
const isPolygon = (project: Project, key: string | undefined) => project.features[key ?? '']?.type === 'polygon'

export function AnalysisSetup({ kind }: { kind: SetUp }) {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const shapes = useView((current) => current.shapes)
  const isTimes = kind === 'times'
  const isReach = kind === 'reach'
  const isOne = kind === 'commingling' || kind === 'flows'
  const isZones = kind === 'microtransit' || isOne
  const fits = (key: string) => (isZones ? isPolygon : kind === 'areaProfile' ? isPlace : isPoint)(project, key)
  const feeds = useFeedOptions({ withRoutes: kind === 'areaProfile', withStops: !isZones })

  // Back from adding something that it lacked.
  const [draft] = useState(() => (isReach ? areaState.get().draft : null))
  useEffect(() => areaState.set({ draft: null }), [])
  const [travel, setInputs] = useState<ReachResult['inputs']>(() => draft?.inputs ?? usualInputs('reach', { ids: [], minutes: [5, 10, 15] }))
  const changeInputs = (change: (inputs: ReachResult['inputs']) => void) => setInputs((now) => { const next = structuredClone(now); change(next); return next })
  const lacksRoutes = isReach && !!travel.transit && !hasRoutes(project)

  const [begun] = useState(() => keysChosen(project, selected, shapes))
  const own = begun.filter(fits)
  const usual = own.length || isTimes || kind === 'flows' ? own : isZones ? microtransitZones(project).slice(0, isOne ? 1 : undefined) : (ANALYSES[kind].start(project, []) as { inputs: { ids: string[] } } | null)?.inputs.ids ?? []
  // Null until someone changes it.
  const [changed, setChoice] = useState<string[] | null>(draft && together(draft.inputs.ids, own))
  const ids = (changed ?? usual).filter(fits)

  // Points are where people go. Anything else is where they are.
  const isArea = begun.length === 1 && isPolygon(project, begun[0])
  const places = own.length || isArea ? [] : begun.filter((key) => isPlace(project, key))
  const [firstArea] = useState(() => (isArea ? begun[0] : activeArea(project)))
  const [chosenField, setField] = useState<Area | null>(null)
  const field: Area = chosenField ?? (places.length ? { around: places } : firstArea ? { areaId: firstArea } : {})
  const [chosenMeasure, setMeasure] = useState<TimesMeasure | null>(null)
  const measure = chosenMeasure ?? (own.length > 1 ? 'between' : own.length ? 'to' : 'jobs')
  const [minutes, setMinutes] = useState<number | null>(MINUTES)
  const [network, setNetwork] = useState<NetworkChoice | 'proposed'>('proposed')
  const hasField = isTimes && measure !== 'between'
  const hasPicker = !isTimes || measure !== 'jobs'

  const last = useRef({ selected, shapes })
  useEffect(() => {
    if (last.current.selected === selected && last.current.shapes === shapes) return
    last.current = { selected, shapes }
    const clicked = keysChosen(project, selected, shapes)
    if (hasField && clicked.length === 1 && isPolygon(project, clicked[0])) return setField({ areaId: clicked[0]! })
    const more = clicked.filter(fits)
    // What it started with gives way to the first thing that someone points at, unless they had pointed at that as well.
    if (hasPicker && more.length) return setChoice(isOne ? more.slice(0, 1) : together(changed ?? own, more))
    const near = clicked.filter((key) => isPlace(project, key))
    if (hasField && near.length) setField({ around: together(chosenField?.around ?? places, near) })
  }, [selected, shapes])

  const close = () => areaState.set({ setup: null })
  useBack(close)
  const least = isTimes ? { jobs: 0, to: 1, between: 2 }[measure] : 1
  const canRun = ids.length >= least && (!hasField || field.around?.length !== 0) && (!isTimes || measure !== 'jobs' || !!minutes) && !lacksRoutes && (!isReach || travel.minutes.length > 0)
  const add = (lack: 'point' | 'feed' | 'route') => leaveSetup({ inputs: { ...travel, ids } }, lack)
  const start = () => {
    const id = isTimes
      ? addResult(kind, [], field.areaId ?? null, (inputs) => {
        if (hasField) setArea(inputs as Area, field)
        const times = inputs as ResultOf<'times'>['inputs']
        Object.assign(times, { measure, ids: measure === 'jobs' ? [] : ids, minutes: minutes ?? MINUTES })
        if (network !== 'proposed') times.transit.network = network
      })
      : addResult(kind, ids, null, (inputs) => {
        if (!isReach) return
        const { transit, minutes } = travel
        delete (inputs as ReachResult['inputs']).transit
        Object.assign(inputs, { ids, minutes, ...(transit && { transit }) })
      })
    if (!id) return
    close()
    select([id])
    runResult(id)
  }
  const label = { areaProfile: 'Around', microtransit: 'Zones', commingling: 'Zone', flows: 'Area', reach: 'From', times: measure === 'to' ? 'To' : 'Places' }[kind]
  return (
    <>
      <div className="details-head"><h2>{ANALYSES[kind].name}</h2><IconButton icon={X} label="Cancel analysis" onClick={close} /></div>
      <div className="details-body">
        <div className="c-section">
          <TipsContext.Provider value={resultTips(kind)}>
          {isTimes && <SelectField label="Times" value={measure} options={MEASURES} onChange={setMeasure} />}
          {isOne && <ZoneField label={label} value={ids[0]} onChange={(id) => setChoice([id])} />}
          {hasPicker && !isOne && <Picker label={label} sections={[...withUsed(project, fits), ...feeds]} chosen={ids} onChange={(next) => { if (next !== 'all') setChoice(next) }} />}
          {isReach && (
            <div className="setup-travel">
              {ids.length > 0
                ? <div className="setup-more"><Button kind="quiet" onClick={() => add('point')}>Add point</Button></div>
                : <Notice kind="warn" text={warnings.noStart} action={{ label: 'Add point', onClick: () => add('point') }} />}
              <SelectField label="Travel" value={travelOf(travel)} options={[...TRAVELS]} onChange={(value) => changeInputs((inputs) => setTravel(inputs, value))} />
              {lacksRoutes && <Notice kind="warn" text={warnings.noRoutes} actions={[{ label: 'Add GTFS feed', onClick: () => add('feed') }, { label: 'Draw transit route', onClick: () => add('route') }]} />}
              <MinutesFields minutes={travel.minutes} max={mostMinutes(travel)} onChange={(set) => changeInputs(({ minutes }) => set(minutes))} />
            </div>
          )}
          {hasField && <AreaField label="Origin area" canBeNear inputs={field} none={AROUND} onChange={setField} />}
          {isTimes && measure === 'jobs' && <AmountField label="Travel time limit" numberLabel="Within minutes" unit="min" min={5} max={90} from={15} to={90} step={5} decimals={0} value={minutes} onChange={setMinutes} />}
          {isTimes && hasTwoNetworks(project) && <SelectField label="Network" value={network} options={NETWORK_CHOICES} onChange={setNetwork} />}
          </TipsContext.Provider>
        </div>
        <div className="c-dialog-actions c-section">
          <Button onClick={close}>Cancel</Button>
          <Button kind="main" disabled={!canRun} onClick={start}>Run</Button>
        </div>
      </div>
    </>
  )
}
