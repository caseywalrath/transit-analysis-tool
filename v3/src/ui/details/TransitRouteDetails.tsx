// What a transit route is and what running it takes.
import { useState } from 'react'
import { dollars, miles } from '../../format.ts'
import {
  choicesIn, costOf, directionName, milesOf, patternName, patternsIn, patternsOf, scopeIn, setMode, setRange, setSpeed, setWays, speedOf, stopsOf, strayStops,
  unlinkStops, waysOf, type Scope, type Ways,
} from '../../project/transit.ts'
import { adaOf, setAda } from '../../project/ada.ts'
import { copyDay, runTimeOf, setRunTime, setTimeline, timelineOf } from '../../project/timeline.ts'
import { setMembership } from '../../project/routes.ts'
import type { DayType, Id, Membership, Mode, Project, Schedule, TransitRoute } from '../../project/types.ts'
import { store } from '../../session.ts'
import { placeStops, setScope } from '../actions.ts'
import { MenuButton, type MenuItem } from '../controls/Menu.tsx'
import { Picker } from '../controls/Picker.tsx'
import { Notice } from '../controls/Notice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { TipsContext } from '../controls/tips.ts'
import { TextField } from '../controls/TextField.tsx'
import { costPerYear } from '../costWords.ts'
import { useProject, useView } from '../hooks.ts'
import { ROUTE_TIPS } from '../tips.ts'
import { useFeedOptions, withUnlisted } from '../results/fields.tsx'
import { mixSchedules } from '../schedule/mix.ts'
import { ScheduleField } from '../schedule/ScheduleField.tsx'
import { warnings } from '../warnings.ts'
import { MODES } from './modes.ts'
import { AdaSwitch, NetworkField } from './NetworkField.tsx'
import { useField } from './useField.ts'
import { Value } from './Value.tsx'

type Ids = { ids: readonly Id[] }
type Routed = { project: Project; route: TransitRoute; scope: Scope }
const tenth = (value: number) => Math.round(value * 10) / 10

function NumberRow({ ids }: Ids) {
  const number = useField('Set number', ids, (project, id) => project.transitRoutes[id]!.number, (draft, id, value) => { draft.transitRoutes[id]!.number = value })
  return <TextField label="Number" {...number} />
}
function ModeRow({ ids }: Ids) {
  const mode = useField<Mode>('Set mode', ids, (project, id) => project.transitRoutes[id]!.mode, setMode)
  return <SelectField label="Mode" options={MODES} {...mode} />
}
function SpeedRow({ ids }: Ids) {
  const speed = useField<number | null>('Set speed', ids, (project, id) => tenth(speedOf(project, project.transitRoutes[id]!)), (draft, id, value) => { if (value) setSpeed(draft, id, value) })
  return <NumberField label="Speed" unit="mph" min={1} max={150} decimals={1} {...speed} />
}
const WAYS: { value: Ways; label: string }[] = [
  { value: 'one', label: 'One way' },
  { value: 'both', label: 'Both ways, same path' },
  { value: 'separate', label: 'Both ways, different paths' },
]
function WaysRow({ ids }: Ids) {
  const ways = useField<Ways>('Set directions', ids, (project, id) => waysOf(project.transitRoutes[id]!), setWays)
  return <SelectField label="Directions" options={WAYS} {...ways} />
}

/** One timeline for each kind of day, averaged over the directions, of a transit route or of several at once. */
function ScheduleRow({ ids, pattern }: Ids & { pattern: Scope['pattern'] }) {
  const project = useProject((current) => current)
  const schedules = ids.map((id) => timelineOf(project, project.transitRoutes[id]!, pattern))
  const schedule = useField<Partial<Schedule>>('Set schedule', ids, () => schedules[0]!, (draft, id, change) => setTimeline(draft, id, pattern, change))
  const copyTo = (from: DayType, to: DayType) => store.edit('Set schedule', (draft) => { for (const id of ids) copyDay(draft, id, pattern, from, to) })
  return <ScheduleField {...schedule} value={mixSchedules(schedules)} onCopy={copyTo} />
}

/** Which of its patterns the timeline and the rows below are about, where a direction has several. */
function PatternRows({ project, route, scope }: Routed) {
  const patterns = choicesIn(route, scope.direction)
  if (patterns.length < 2) return null
  const pattern = scope.pattern === null ? null : patterns[scope.pattern]!
  // In the order of travel, of the whole path even when this pattern covers part of it.
  const stops = () => {
    const { from: _, to: __, ...path } = pattern!.path
    return stopsOf(project, { ...pattern!, path }).map((id) => ({ value: id, label: project.features[id]!.name }))
  }
  const range = (end: 'from' | 'to', label: string, everything: string) => (
    <SelectField
      label={label}
      options={[{ value: '', label: everything }, ...stops()]}
      value={pattern!.path[end] ?? ''}
      onChange={(id) => store.edit('Set pattern', (draft) => setRange(draft, route.id, scope, end, id || null))}
    />
  )
  return (
    <>
      <SelectField
        label="Pattern"
        options={[{ value: '', label: 'All patterns' }, ...patterns.map((one, i) => ({ value: String(i), label: patternName(project, one, i) }))]}
        value={scope.pattern === null ? '' : String(scope.pattern)}
        onChange={(value) => setScope({ ...scope, pattern: value ? Number(value) : null })}
      />
      {pattern && range('from', 'From', 'Start')}
      {pattern && range('to', 'To', 'End')}
    </>
  )
}
/** What each direction has of its own: a name, a run time and a length. */
function DirectionRows({ project, route, scope }: Routed) {
  const chosen = scope.direction === null ? null : route.directions[scope.direction]!
  const name = useField('Rename direction', [route.id], () => (chosen ? directionName(project, chosen) : ''), (draft, id, value) => {
    const direction = draft.transitRoutes[id]!.directions[scope.direction ?? 0]!
    if (value.trim()) direction.name = value
    else delete direction.name
  })
  if (!route.directions[1]) return null
  return (
    <>
      <div className="c-field">
        <Segmented
          label="Direction"
          options={[{ value: 'both', label: 'Both' }, ...route.directions.map((direction) => ({ value: String(direction.id), label: directionName(project, direction) }))]}
          value={scope.direction === null ? 'both' : String(scope.direction)}
          onChange={(value) => setScope({ ...scope, direction: value === 'both' ? null : (Number(value) as 0 | 1) })}
        />
      </div>
      {chosen && <TextField key={scope.direction} label="Direction" {...name} />}
    </>
  )
}

function RunTimeRow({ route, scope }: Routed) {
  const time = useField<number | null>('Set run time', [route.id], (current, id) => tenth(runTimeOf(current, current.transitRoutes[id]!, scope)), (draft, id, value) => setRunTime(draft, id, scope, value))
  return <NumberField label="Run time" unit="min" min={0.1} max={600} decimals={1} optional {...time} />
}

const SPACINGS: { label: string; every: number | 'crossings' }[] = [
  { label: 'Cross streets', every: 'crossings' },
  { label: 'Every ⅛ mi', every: 1 / 8 },
  { label: 'Every ¼ mi', every: 1 / 4 },
  { label: 'Every ⅓ mi', every: 1 / 3 },
  { label: 'Every ½ mi', every: 1 / 2 },
  { label: 'Every 1 mi', every: 1 },
]
function StopsRow({ project, route }: Omit<Routed, 'scope'>) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<(() => void) | null>(null)
  const place = async (every: number | 'crossings' | 'none') => {
    setFailed(null)
    setBusy(true)
    await placeStops(route.id, every).catch(() => setFailed(() => () => void place(every)))
    setBusy(false)
  }
  const has = patternsOf(route).some(({ stopIds }) => stopIds.length)
  const stray = strayStops(project, route)
  const items: MenuItem[] = SPACINGS.map(({ label, every }) => ({ label, onSelect: () => void place(every) }))
  if (has) items.push('line', { label: 'None', onSelect: () => void place('none') })
  return (
    <>
      <Row label="Stops">{busy ? <Progress label="Finding cross streets" share={null} /> : <MenuButton label="Place" items={items} />}</Row>
      {failed && <Notice kind="error" text={warnings.crossStreetsFailed} action={{ label: 'Retry', onClick: failed }} />}
      {stray.length > 0 && <Notice kind="warn" text={warnings.strayStops} action={{ label: 'Remove', onClick: () => store.edit('Remove stops', (draft) => unlinkStops(draft, stray, [draft.transitRoutes[route.id]!])) }} />}
    </>
  )
}

function NetworkRow({ ids }: { ids: readonly Id[] }) {
  const project = useProject((current) => current)
  const of = ({ transitRoutes }: Project, id: Id): Membership => transitRoutes[id]!.network ?? 'proposed'
  return <NetworkField values={ids.map((id) => of(project, id))} onChange={(change) => store.edit('Set network', (draft) => { for (const id of ids) setMembership(draft, id, change(of(draft, id))) })} />
}
function AdaRow({ ids }: { ids: readonly Id[] }) {
  const project = useProject((current) => current)
  return <AdaSwitch values={ids.map((id) => adaOf(project, id, project.transitRoutes[id]!.mode))} onChange={(status) => store.edit('Set ADA paratransit', (draft) => { for (const id of ids) setAda(draft, id, draft.transitRoutes[id]!.mode, status) })} />
}
/** The transit routes of feeds that it stands in for. */
function ReplacesRow({ project, route }: Omit<Routed, 'scope'>) {
  const sections = useFeedOptions({ withRoutes: true, withStops: false })
  if (!sections.length) return null
  const { replaces = [] } = route
  const change = (chosen: string[] | 'all') => {
    if (chosen === 'all') return
    const next = withUnlisted(project, sections, replaces, chosen)
    store.edit('Set replaced transit routes', (draft) => {
      const own = draft.transitRoutes[route.id]!
      // A copy keeps its original first.
      own.replaces = [...replaces.filter((key) => next.includes(key)), ...next.filter((key) => !replaces.includes(key))]
      if (!own.replaces.length) delete own.replaces
    })
  }
  return <TipsContext.Provider value={ROUTE_TIPS}><Picker label="Replaces" sections={sections} chosen={replaces} onChange={change} /></TipsContext.Provider>
}

/** One value for both directions when it reads the same, else one for each. */
const each = (values: readonly string[]) => [...new Set(values)].join(' / ')

function Totals({ project, route, scope }: Routed) {
  const cost = costOf(project, route)
  return (
    <div className="c-section">
      <Value label="Length">{each(patternsIn(route, { ...scope, pattern: scope.pattern ?? 0 }).map((pattern) => miles(milesOf(project, pattern))))}</Value>
      <Value label="Vehicles">{String(cost.vehicles)}</Value>
      <Value label={costPerYear(project)}>{dollars(cost.perYear.cost)}</Value>
    </div>
  )
}

/** One transit route. */
export function TransitRouteDetails({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const asked = useView((current) => current.scope)
  const route = project.transitRoutes[id]!
  const scope = scopeIn(route, asked)
  const ids = [id]
  const routed = { project, route, scope }
  return (
    <>
      <div className="c-section">
        <NumberRow ids={ids} />
        <ModeRow ids={ids} />
        <SpeedRow ids={ids} />
        <WaysRow ids={ids} />
        <StopsRow project={project} route={route} />
        <NetworkRow ids={ids} />
        <AdaRow ids={ids} />
        <ReplacesRow project={project} route={route} />
      </div>
      <Section title="Schedule">
        <PatternRows {...routed} />
        <ScheduleRow ids={ids} pattern={scope.pattern} />
        <DirectionRows {...routed} />
        <RunTimeRow {...routed} />
      </Section>
      <Totals {...routed} />
    </>
  )
}

/** Several of them: what they share. */
export function TransitRoutesDetails({ ids }: Ids) {
  return (
    <>
      <div className="c-section">
        <ModeRow ids={ids} />
        <SpeedRow ids={ids} />
        <WaysRow ids={ids} />
        <NetworkRow ids={ids} />
        <AdaRow ids={ids} />
      </div>
      <Section title="Schedule">
        <ScheduleRow ids={ids} pattern={null} />
      </Section>
    </>
  )
}
