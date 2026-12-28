// What a new analysis is about, for those that would have to guess it. Any other runs at once, from what is selected. The kind of answer
// comes first, then only what that answer needs. The rest is in the settings of the result.
// What is clicked on the map or in the list meanwhile is added.
import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ANALYSES, isPlace, isPoint } from '../../analyses/index.ts'
import { activeArea, areaState, type SetUp, type SetupChoices } from '../../areaState.ts'
import { USUAL_ZONE } from '../../engines/microtransit.ts'
import { DAY_END } from '../../engines/schedule.ts'
import { keysChosen, routesFor } from '../../feeds.ts'
import { isRidden, splitOf, USUAL_MINUTES, USUAL_PERIOD } from '../../project/flows.ts'
import { hasRoutes, hasTwoNetworks, networkMeant } from '../../project/routes.ts'
import { isZone, leastPlaces, microtransitZones, patternOf, placesOf, zonesOf } from '../../project/microtransit.ts'
import { agencyOf, setAgency } from '../../project/paratransit.ts'
import { mostMinutes, setTravel, USUAL_TIMES } from '../../project/travelshed.ts'
import type { FlowsResult, NetworkChoice, Project, ReachResult, ResultOf, ZoneService } from '../../project/types.ts'
import { addResult, resultToBe, runResult, usualInputs, type NewResult } from '../../results.ts'
import { store } from '../../session.ts'
import { select } from '../../view.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { Button } from '../controls/Button.tsx'
import { ChoiceField } from '../controls/Choice.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Notice } from '../controls/Notice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Picker } from '../controls/Picker.tsx'
import { Row } from '../controls/Row.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { TipsContext } from '../controls/tips.ts'
import { resultTips } from '../tips.ts'
import { useBack } from '../back.ts'
import { AROUND } from '../details/words.ts'
import { useFeeds, useProject, useView } from '../hooks.ts'
import { warnings } from '../warnings.ts'
import { AddPoint, AreaField, DayField, NETWORK_CHOICES, optionsOf, PeriodField, RoutesPicker, setArea, setDay, useFeedOptions, withUsed, type Area } from './fields.tsx'
import { SHOWN } from './flowWords.ts'
import { LocationField, LocationsField, TransitField } from './LocationFields.tsx'
import { PERIODS } from './inputs.tsx'
import { MinutesFields, TravelField, ViewField } from './TravelInputs.tsx'
import { PatternFields, SizeFields, ZoneField } from './MicrotransitInputs.tsx'
import { sizeOf } from './ResultDetails.tsx'
import { leaveSetup, type Lack } from './setupDraft.ts'

/** Until someone sets it. */
const MINUTES = 45
const together = (some: readonly string[], more: readonly string[]) => [...new Set([...some, ...more])]
const isPolygon = (project: Project, key: string | undefined) => project.features[key ?? '']?.type === 'polygon'

export function AnalysisSetup({ kind }: { kind: SetUp }) {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const shapes = useView((current) => current.shapes)
  const isTravel = kind === 'reach' || kind === 'times'
  const isFlows = kind === 'flows'
  const isZones = kind === 'microtransit' || kind === 'commingling'
  const fits = (key: string) => (isZones || isFlows ? isPolygon : kind === 'areaProfile' ? isPlace : isPoint)(project, key)
  const feeds = useFeedOptions({ withRoutes: kind === 'areaProfile', withStops: !isZones && !isFlows })

  // What it had before something was added that it lacked.
  const [draft] = useState(() => areaState.get().draft)
  useEffect(() => areaState.set({ draft: null }), [])
  const [begun] = useState(() => keysChosen(project, selected, shapes))
  const own = begun.filter(fits)
  const [choices, setChoices] = useState<SetupChoices>(() => {
    if (draft) return { ...draft, ids: draft.ids && together(draft.ids, own) }
    const travel: ReachResult['inputs'] = usualInputs('reach', { ids: [], minutes: [...USUAL_TIMES.foot] })
    const { day, from, to }: SetupChoices['ride'] = travel.transit ?? USUAL_PERIOD
    return {
      ids: null, field: null, measure: null, minutes: isFlows ? USUAL_MINUTES : MINUTES, network: 'proposed', ride: isTravel ? { ...(day && { day }), from, to } : USUAL_PERIOD,
      travel, routes: 'all', show: isFlows && own.length > 1 ? 'connections' : 'home', split: [], lines: 'all',
      overTime: false, service: { hours: { ...USUAL_ZONE.hours } }, perYear: null,
    }
  })
  const set = (change: Partial<SetupChoices>) => setChoices((now) => ({ ...now, ...change }))
  const { travel, field: chosenField, minutes, network, ride, routes, show, split, lines, overTime, service, perYear } = choices
  const changeTravel = (change: (inputs: ReachResult['inputs']) => void) => setChoices((now) => { const next = structuredClone(now.travel); change(next); return { ...now, travel: next } })

  const changeService = (_: string, to: (service: ZoneService) => void) => setChoices((now) => { const next = structuredClone(now.service); to(next); return { ...now, service: next } })

  // Points are where people go or come from. A polygon is where they are.
  const isArea = begun.length === 1 && isPolygon(project, begun[0])
  const view = !isTravel ? null : choices.measure ?? (kind === 'reach' ? 'from' : own.length > 1 ? 'between' : own.length ? 'to' : 'jobs')
  const isReach = view === 'from'
  const isTimes = isTravel && !isReach
  const isBetween = isFlows && show === 'connections'
  /** Only one polygon. */
  const isOne = kind === 'commingling' || (isFlows && !isBetween)
  const area = activeArea(project)
  const usual = own.length ? own
    : isFlows ? (area ? [area] : [])
      : isZones ? microtransitZones(project).slice(0, isOne ? 1 : undefined)
        : (ANALYSES[isTravel ? 'reach' : kind].start(project, []) as { inputs: { ids: string[] } } | null)?.inputs.ids ?? []
  const all = (choices.ids ?? (usual.length || !isZones || !area ? usual : [area])).filter(fits)
  const ids = isOne ? all.slice(0, 1) : all

  const places = own.length || isArea ? [] : begun.filter((key) => isPlace(project, key))
  const [firstArea] = useState(() => (isArea ? begun[0] : area))
  const field: Area = chosenField ?? (places.length ? { around: places } : firstArea ? { areaId: firstArea } : {})
  const hasField = isTimes && view !== 'between'
  const hasPicker = view !== 'jobs'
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
  const least = view ? { from: 1, jobs: 0, to: 1, between: 2 }[view] : isBetween && !splitOf({ between: ids, split }).length ? 2 : 1
  const lacksPlaces = isShared && zonesOf(project, ids).some((zone) => !zone.zone && placesOf(project, zone.parts, service).length < leastPlaces(patternOf(service)))
  const canRun = ids.length >= least && !lacksPlaces && (!hasField || field.around?.length !== 0) && (!(view === 'jobs' || isRiding) || !!minutes) && !lacksRoutes && (!isReach || travel.minutes.length > 0)
  const add = (lack: Lack) => leaveSetup(kind, { ...choices, measure: view, ids: choices.ids ?? ids }, lack)
  const toBe = (): NewResult => {
    const ridden = () => ({ ...ride, ...(network !== 'proposed' && { network }) })
    return isTimes
      ? ['times', [], field.areaId ?? null, (inputs) => {
        if (hasField) setArea(inputs as Area, field)
        const times = inputs as ResultOf<'times'>['inputs']
        Object.assign(times, { measure: view, ids: view === 'jobs' ? [] : ids, minutes: minutes ?? MINUTES })
        times.transit = { routes, ...ridden() }
      }]
      : [isReach ? 'reach' : kind, ids, null, (inputs) => {
        if (isReach) {
          const { transit, minutes } = travel
          delete (inputs as ReachResult['inputs']).transit
          Object.assign(inputs, { ids, minutes, ...(transit && { transit: { routes, ...ridden(), ...(transit.only && { only: transit.only }) } }) })
        } else if (isFlows) {
          const own = inputs as FlowsResult['inputs']
          delete own.show
          if (show !== 'work') own.show = show
          if (isBetween) { delete own.areaId; Object.assign(own, { between: ids, split: splitOf({ between: ids, split }) }) }
          else own.areaId = ids[0]!
          own.lines = lines
          if (isRiding) Object.assign(own, { minutes, transit: { routes: 'all', ...ridden() } })
          // What changes comes first when two networks are compared.
          if (isRiding && isBetween && network === 'compare') delete own.lines
        } else if (kind === 'areaProfile') {
          if (overTime) Object.assign(inputs, { overTime })
        } else if (isShared) Object.assign(inputs, service)
      }]
  }
  const start = () => {
    if (lacksTrips && perYear !== null) store.edit('Set paratransit trips', (draft) => setAgency(draft, 'trips', perYear))
    const id = addResult(...toBe())
    if (!id) return
    close()
    select([id])
    runResult(id)
  }
  const label = view ? { from: 'From', to: 'To', between: 'Places', jobs: '' }[view] : { areaProfile: 'Around', microtransit: 'Zones', commingling: 'Zone', flows: 'Locations', reach: '', times: '' }[kind]
  const { weekday } = service.hours
  const opened = useFeeds().opened
  const large = useMemo(() => {
    const result = hasField && canRun ? resultToBe(project, toBe()) : null
    return result && sizeOf(project, result).text
  }, [project, choices, own.join(), places.join(), view, canRun, opened])
  return (
    <>
      <div className="details-head"><h2>{ANALYSES[kind].name}</h2><IconButton icon={X} label="Cancel analysis" onClick={close} /></div>
      <div className="details-body">
        <div className="c-section setup-fields">
          <TipsContext.Provider value={resultTips(isTimes ? 'times' : kind === 'times' ? 'reach' : kind)}>
          {view && <ViewField value={view} onChange={(value) => set({ measure: value })} />}
          {isFlows && <ChoiceField label="Commutes" look="icons" value={show} options={SHOWN} onChange={(value) => set({ show: value })} />}
          {isOne && isFlows && <LocationField value={ids[0]} onChange={(id) => set({ ids: [id] })} onDraw={() => add('polygon')} />}
          {isBetween && <LocationsField between={ids} split={split} onChange={(locations) => set({ ids: locations.between, split: locations.split })} onDraw={() => add('polygon')} />}
          {isOne && !isFlows && <ZoneField label={label} value={ids[0]} onChange={(id) => set({ ids: [id] })} />}
          {isFlows && <TransitField value={lines} onChange={(value) => set({ lines: value! })} />}
          {hasPicker && !isOne && !isFlows && (
            <Picker label={label} sections={isZones ? optionsOf(project, fits) : [...withUsed(project, fits), ...feeds]} chosen={ids} onChange={(next) => { if (next !== 'all') set({ ids: next }) }}
              {...(isTravel && { beside: <AddPoint onClick={() => add('point')} /> })} />
          )}
          {isReach && <TravelField inputs={travel} onChange={(value) => changeTravel((inputs) => setTravel(inputs, value))} />}
          {lacksRoutes && <Notice kind="warn" text={warnings.noRoutes} actions={[{ label: 'Add GTFS feed', onClick: () => add('feed') }, { label: 'Draw transit route', onClick: () => add('route') }]} />}
          {isReach && <MinutesFields minutes={travel.minutes} max={mostMinutes(travel)} onChange={(change) => changeTravel(({ minutes }) => change(minutes))} />}
          {hasField && <AreaField label="Origin area" canBeNear inputs={field} none={AROUND} onChange={(value) => set({ field: value })} />}
          {(view === 'jobs' || isRiding) && <AmountField label="Travel time limit" numberLabel="Within minutes" unit="min" min={5} max={90} from={15} to={90} step={5} decimals={0} value={minutes} onChange={(value) => set({ minutes: value })} />}
          {isByTransit && !lacksRoutes && (
            <>
              {isTravel && <RoutesPicker network={networkMeant(project, network)} chosen={routes} onChange={(chosen) => set({ routes: chosen })} />}
              <DayField day={ride.day} onChange={(day) => { const next = { ...ride }; setDay(next, day); set({ ride: next }) }} />
              <PeriodField label={view === 'to' ? 'Arriving' : 'Leaving'} from={ride.from} to={ride.to} onChange={(from, to) => set({ ride: { ...ride, from, to } })} />
            </>
          )}
          {isByTransit && (!isFlows || isBetween) && hasTwoNetworks(project) && (
            <ChoiceField label="Network" value={network} options={NETWORK_CHOICES} onChange={(value: NetworkChoice | 'proposed') => set({ network: value, routes: routesFor(project, routes, value === 'proposed' ? undefined : value) })} />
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
          {large && <span className="setup-size">{large}</span>}
          <Button onClick={close}>Cancel</Button>
          <Button kind="main" disabled={!canRun} onClick={start}>Run</Button>
        </div>
      </div>
    </>
  )
}
