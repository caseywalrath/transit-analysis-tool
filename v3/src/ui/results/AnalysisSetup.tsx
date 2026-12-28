// What a new analysis is about, for those that would have to guess it. Any other runs at once, from what is selected. The kind of answer
// comes first, then only what that answer needs. The rest is in the settings of the result.
// What is clicked on the map or in the list meanwhile is added.
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ANALYSES, isPlace, isPoint } from '../../analyses/index.ts'
import { activeArea, areaState, type SetUp, type SetupChoices } from '../../areaState.ts'
import { USUAL_ZONE } from '../../engines/microtransit.ts'
import { DAY_END } from '../../engines/schedule.ts'
import { keysChosen } from '../../feeds.ts'
import { isRidden, SHOWS, USUAL_MINUTES, USUAL_PERIOD } from '../../project/flows.ts'
import { hasRoutes, hasTwoNetworks } from '../../project/routes.ts'
import { isZone, leastPlaces, microtransitZones, patternOf, placesOf, zonesOf } from '../../project/microtransit.ts'
import { agencyOf, setAgency } from '../../project/paratransit.ts'
import { mostMinutes, setTravel, TRAVELS, travelOf } from '../../project/travelshed.ts'
import type { FlowsResult, NetworkChoice, Project, ReachResult, ResultOf, ZoneService } from '../../project/types.ts'
import { addResult, runResult, usualInputs } from '../../results.ts'
import { store } from '../../session.ts'
import { select } from '../../view.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Notice } from '../controls/Notice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Picker } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { TipsContext } from '../controls/tips.ts'
import { resultTips } from '../tips.ts'
import { useBack } from '../back.ts'
import { AROUND } from '../details/words.ts'
import { useProject, useView } from '../hooks.ts'
import { warnings } from '../warnings.ts'
import { AreaField, DayField, NETWORK_CHOICES, optionsOf, PeriodField, setArea, setDay, useFeedOptions, withUsed, type Area } from './fields.tsx'
import { BETWEEN, LINES } from './flowWords.ts'
import { PolygonField } from './PolygonField.tsx'
import { MEASURES, MinutesFields, PERIODS } from './inputs.tsx'
import { PatternFields, SizeFields, ZoneField } from './MicrotransitInputs.tsx'
import { leaveSetup, type Lack } from './setupDraft.ts'

/** Until someone sets it. */
const MINUTES = 45
const together = (some: readonly string[], more: readonly string[]) => [...new Set([...some, ...more])]
const isPolygon = (project: Project, key: string | undefined) => project.features[key ?? '']?.type === 'polygon'
const choicesOf = <T extends string>(names: Record<T, string>) => (Object.keys(names) as T[]).map((value) => ({ value, label: names[value] }))

export function AnalysisSetup({ kind }: { kind: SetUp }) {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const shapes = useView((current) => current.shapes)
  const isTimes = kind === 'times'
  const isReach = kind === 'reach'
  const isFlows = kind === 'flows'
  const isZones = kind === 'microtransit' || kind === 'commingling'
  const fits = (key: string) => (isZones || isFlows ? isPolygon : kind === 'areaProfile' ? isPlace : isPoint)(project, key)
  const feeds = useFeedOptions({ withRoutes: kind === 'areaProfile', withStops: !isZones && !isFlows })

  // What it had before something was added that it lacked.
  const [draft] = useState(() => areaState.get().draft)
  useEffect(() => areaState.set({ draft: null }), [])
  const [begun] = useState(() => keysChosen(project, selected, shapes))
  const own = begun.filter(fits)
  const [choices, setChoices] = useState<SetupChoices>(() => (draft ? { ...draft, ids: draft.ids && together(draft.ids, own) } : {
    ids: null, field: null, measure: null, minutes: isFlows ? USUAL_MINUTES : MINUTES, network: 'proposed', ride: USUAL_PERIOD,
    travel: usualInputs('reach', { ids: [], minutes: [5, 10, 15] }), show: isFlows && own.length > 1 ? 'connections' : 'work', between: own.length > 1 ? 'polygons' : 'cities', lines: null,
    overTime: false, service: { hours: { ...USUAL_ZONE.hours } }, perYear: null,
  }))
  const set = (change: Partial<SetupChoices>) => setChoices((now) => ({ ...now, ...change }))
  const { travel, field: chosenField, minutes, network, ride, show, between, overTime, service, perYear } = choices
  const changeTravel = (change: (inputs: ReachResult['inputs']) => void) => setChoices((now) => { const next = structuredClone(now.travel); change(next); return { ...now, travel: next } })

  const changeService = (_: string, to: (service: ZoneService) => void) => setChoices((now) => { const next = structuredClone(now.service); to(next); return { ...now, service: next } })

  const isConnections = isFlows && show === 'connections'
  const isBetween = isConnections && between === 'polygons'
  const lines = choices.lines ?? (isConnections && hasRoutes(project) ? 'without' : 'all')
  /** Only one polygon. */
  const isOne = kind === 'commingling' || (isFlows && !isBetween)
  const area = activeArea(project)
  const usual = own.length || isTimes || isBetween ? own
    : isFlows ? (area ? [area] : [])
      : isZones ? microtransitZones(project).slice(0, isOne ? 1 : undefined)
        : (ANALYSES[kind].start(project, []) as { inputs: { ids: string[] } } | null)?.inputs.ids ?? []
  const all = (choices.ids ?? (usual.length || !isZones || !area ? usual : [area])).filter(fits)
  const ids = isOne ? all.slice(0, 1) : all

  // Points are where people go. Anything else is where they are.
  const isArea = begun.length === 1 && isPolygon(project, begun[0])
  const places = own.length || isArea ? [] : begun.filter((key) => isPlace(project, key))
  const [firstArea] = useState(() => (isArea ? begun[0] : area))
  const field: Area = chosenField ?? (places.length ? { around: places } : firstArea ? { areaId: firstArea } : {})
  const measure = choices.measure ?? (own.length > 1 ? 'between' : own.length ? 'to' : 'jobs')
  const hasField = isTimes && measure !== 'between'
  const hasPicker = !isTimes || measure !== 'jobs'
  const isRiding = isFlows && isRidden(lines)
  const isByTransit = isTimes || isRiding || (isReach && !!travel.transit)
  const lacksRoutes = isByTransit && !hasRoutes(project)
  /** Polygons that say nothing of their own go by what is chosen here. */
  const isShared = isZones && ids.some((id) => !isZone(project, id))
  const lacksTrips = kind === 'commingling' && agencyOf(project.study).trips === null

  const last = useRef({ selected, shapes })
  useEffect(() => {
    if (last.current.selected === selected && last.current.shapes === shapes) return
    last.current = { selected, shapes }
    const clicked = keysChosen(project, selected, shapes)
    if (hasField && clicked.length === 1 && isPolygon(project, clicked[0])) return set({ field: { areaId: clicked[0]! } })
    const more = clicked.filter(fits)
    // What it started with gives way to the first thing that someone points at, unless they had pointed at that as well.
    if (hasPicker && more.length) return set({ ids: isOne ? more.slice(0, 1) : together(choices.ids ?? own, more) })
    const near = clicked.filter((key) => isPlace(project, key))
    if (hasField && near.length) set({ field: { around: together(chosenField?.around ?? places, near) } })
  }, [selected, shapes])

  const close = () => areaState.set({ setup: null })
  useBack(close)
  const least = isTimes ? { jobs: 0, to: 1, between: 2 }[measure] : isBetween ? 2 : 1
  const lacksPlaces = isShared && zonesOf(project, ids).some((zone) => !zone.zone && placesOf(project, zone.parts, service).length < leastPlaces(patternOf(service)))
  const canRun = ids.length >= least && !lacksPlaces && (!hasField || field.around?.length !== 0) && (!((isTimes && measure === 'jobs') || isRiding) || !!minutes) && !lacksRoutes && (!isReach || travel.minutes.length > 0)
  const add = (lack: Lack) => leaveSetup(kind, { ...choices, ids: choices.ids ?? ids }, lack)
  const start = () => {
    if (lacksTrips && perYear !== null) store.edit('Set paratransit trips', (draft) => setAgency(draft, 'trips', perYear))
    const ridden = () => ({ ...ride, ...(network !== 'proposed' && { network }) })
    const id = isTimes
      ? addResult(kind, [], field.areaId ?? null, (inputs) => {
        if (hasField) setArea(inputs as Area, field)
        const times = inputs as ResultOf<'times'>['inputs']
        Object.assign(times, { measure, ids: measure === 'jobs' ? [] : ids, minutes: minutes ?? MINUTES })
        times.transit = { routes: 'all', ...ridden() }
      })
      : addResult(kind, ids, null, (inputs) => {
        if (isReach) {
          const { transit, minutes } = travel
          delete (inputs as ReachResult['inputs']).transit
          Object.assign(inputs, { ids, minutes, ...(transit && { transit }) })
        } else if (isFlows) {
          const own = inputs as FlowsResult['inputs']
          if (show !== 'work') own.show = show
          if (isBetween) Object.assign(own, { between: ids, areaId: undefined })
          else own.areaId = ids[0]!
          if (isBetween) delete own.areaId
          own.lines = lines
          if (isRiding) Object.assign(own, { minutes, transit: { routes: 'all', ...ridden() } })
          // What changes comes first when two networks are compared.
          if (isRiding && isConnections && network === 'compare' && !choices.lines) delete own.lines
        } else if (kind === 'areaProfile') {
          if (overTime) Object.assign(inputs, { overTime })
        } else if (isShared) Object.assign(inputs, service)
      })
    if (!id) return
    close()
    select([id])
    runResult(id)
  }
  const label = { areaProfile: 'Around', microtransit: 'Zones', commingling: 'Zone', flows: isBetween ? 'Polygons' : 'Area', reach: 'From', times: measure === 'to' ? 'To' : 'Places' }[kind]
  const canAddPoint = isReach || (isTimes && hasPicker)
  const { weekday } = service.hours
  return (
    <>
      <div className="details-head"><h2>{ANALYSES[kind].name}</h2><IconButton icon={X} label="Cancel analysis" onClick={close} /></div>
      <div className="details-body">
        <div className="c-section setup-fields">
          <TipsContext.Provider value={resultTips(kind)}>
          {isTimes && <SelectField label="Times" value={measure} options={MEASURES} onChange={(value) => set({ measure: value })} />}
          {isFlows && <SelectField label="Show" value={show} options={choicesOf(SHOWS)} onChange={(value) => set({ show: value })} />}
          {isConnections && <SelectField label="Between" value={between} options={choicesOf(BETWEEN)} onChange={(value) => set({ between: value })} />}
          {isOne && isFlows && <PolygonField label={label} value={ids[0]} onChange={(id) => set({ ids: [id] })} />}
          {isOne && !isFlows && <ZoneField label={label} value={ids[0]} onChange={(id) => set({ ids: [id] })} />}
          {isFlows && <SelectField label="Lines" value={lines} options={choicesOf(LINES)} onChange={(value) => set({ lines: value })} />}
          {hasPicker && !isOne && (
            <Picker label={label} sections={isZones || isFlows ? optionsOf(project, fits) : [...withUsed(project, fits), ...feeds]} chosen={ids} onChange={(next) => { if (next !== 'all') set({ ids: next }) }}
              {...(canAddPoint && { action: { label: 'Add point', onClick: () => add('point') } })} />
          )}
          {canAddPoint && (ids.length > 0
            ? <div className="setup-more"><Button onClick={() => add('point')}>Add point</Button></div>
            : <Notice kind="warn" text={isReach ? warnings.noStart : warnings.noPlaceChosen} action={{ label: 'Add point', onClick: () => add('point') }} />)}
          {isReach && <SelectField label="Travel" value={travelOf(travel)} options={[...TRAVELS]} onChange={(value) => changeTravel((inputs) => setTravel(inputs, value))} />}
          {lacksRoutes && <Notice kind="warn" text={warnings.noRoutes} actions={[{ label: 'Add GTFS feed', onClick: () => add('feed') }, { label: 'Draw transit route', onClick: () => add('route') }]} />}
          {isReach && <MinutesFields minutes={travel.minutes} max={mostMinutes(travel)} onChange={(change) => changeTravel(({ minutes }) => change(minutes))} />}
          {hasField && <AreaField label="Origin area" canBeNear inputs={field} none={AROUND} onChange={(value) => set({ field: value })} />}
          {((isTimes && measure === 'jobs') || isRiding) && <AmountField label="Travel time limit" numberLabel="Within minutes" unit="min" min={5} max={90} from={15} to={90} step={5} decimals={0} value={minutes} onChange={(value) => set({ minutes: value })} />}
          {isByTransit && !lacksRoutes && (
            <>
              <DayField day={(isReach ? travel.transit : ride)?.day} onChange={(day) => { if (isReach) changeTravel(({ transit }) => setDay(transit!, day)); else { const next = { ...ride }; setDay(next, day); set({ ride: next }) } }} />
              <PeriodField label={isTimes && measure === 'to' ? 'Arriving' : 'Leaving'} from={isReach ? travel.transit!.from : ride.from} to={isReach ? travel.transit!.to : ride.to}
                onChange={(from, to) => { if (isReach) changeTravel(({ transit }) => { Object.assign(transit!, { from, to }) }); else set({ ride: { ...ride, from, to } }) }} />
            </>
          )}
          {isByTransit && (!isFlows || isConnections) && hasTwoNetworks(project) && (
            <SelectField label="Network" value={isReach ? travel.transit!.network ?? 'proposed' : network} options={NETWORK_CHOICES} onChange={(value: NetworkChoice | 'proposed') => {
              if (isReach) changeTravel(({ transit }) => { if (value === 'proposed') delete transit!.network; else transit!.network = value })
              else set({ network: value })
            }} />
          )}
          {kind === 'areaProfile' && <Row label="Period"><Segmented label="Period" value={overTime ? 'over' : 'latest'} options={PERIODS} onChange={(value) => set({ overTime: value === 'over' })} /></Row>}
          {isShared && (
            <>
              {weekday && <PeriodField label="Weekday hours" from={weekday.from} to={weekday.to} onChange={(from, to) => set({ service: { ...service, hours: { ...service.hours, weekday: { from: Math.min(DAY_END - 60, from), to: Math.min(DAY_END, to) } } } })} />}
              <SizeFields service={service} onChange={changeService} />
              <PatternFields service={service} onChange={changeService} areas={zonesOf(project, ids).filter(({ zone }) => !zone)} onAdd={() => add('point')} />
            </>
          )}
          {lacksTrips && <NumberField label="Paratransit trips/yr" optional min={1} max={100_000_000} decimals={0} value={perYear} onChange={(value) => set({ perYear: value })} />}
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
