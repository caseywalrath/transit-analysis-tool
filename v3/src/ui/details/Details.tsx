import { Ellipsis, StickyNote, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { areaSqMi } from '../../engines/areas.ts'
import { lengthMi } from '../../engines/paths.ts'
import { itemOf, kindOf, usedBy } from '../../project/items.ts'
import type { Id, Mode, PointFeature, Project } from '../../project/types.ts'
import { store } from '../../session.ts'
import { select } from '../../view.ts'
import { itemMenu } from '../actions.ts'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton, type MenuItem } from '../controls/Menu.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { TextField } from '../controls/TextField.tsx'
import { miles, squareMiles } from '../../format.ts'
import { useProject, useView } from '../hooks.ts'
import { Badge, Mark } from '../list/Mark.tsx'
import { LookSection } from './LookSection.tsx'
import { MODES } from './modes.ts'
import { useField } from './useField.ts'

type Ids = { ids: readonly Id[] }

function NameField({ id }: { id: Id }) {
  const name = useField('Rename', [id], (project, one) => itemOf(project, one)?.name ?? '', (draft, one, value, was) => {
    const item = itemOf(draft, one)
    if (item) item.name = value.trim() || was
  })
  return <TextField label="Name" hideLabel {...name} />
}

function NumberRow({ ids }: Ids) {
  const number = useField('Set number', ids, (project, id) => project.transitRoutes[id]?.number ?? '', (draft, id, value) => {
    const route = draft.transitRoutes[id]
    if (route) route.number = value
  })
  return <TextField label="Number" {...number} />
}

function ModeRow({ ids }: Ids) {
  const mode = useField<Mode>('Set mode', ids, (project, id) => project.transitRoutes[id]?.mode ?? 'bus', (draft, id, value) => {
    const route = draft.transitRoutes[id]
    if (route) route.mode = value
  })
  return <SelectField label="Mode" options={MODES} {...mode} />
}

const ROLES = [
  { value: 'none', label: 'None' },
  { value: 'stop', label: 'Stop' },
  { value: 'site', label: 'Site' },
] as const

function TypeRow({ ids }: Ids) {
  const role = useField<(typeof ROLES)[number]['value']>(
    'Set type',
    ids,
    (project, id) => (project.features[id] as PointFeature | undefined)?.role ?? 'none',
    (draft, id, value) => {
      const point = draft.features[id]
      if (point?.type === 'point') point.role = value === 'none' ? null : value
    },
  )
  return (
    <div className="c-row">
      <span className="c-row-label">Type</span>
      <Segmented label="Type" options={[...ROLES]} {...role} />
    </div>
  )
}

function StopCodeRow({ ids }: Ids) {
  const code = useField('Set stop code', ids, (project, id) => (project.features[id] as PointFeature | undefined)?.stopCode ?? '', (draft, id, value) => {
    const point = draft.features[id]
    if (point?.type !== 'point') return
    if (value) point.stopCode = value
    else delete point.stopCode
  })
  return <TextField label="Stop code" {...code} />
}

function StudyRow({ ids }: Ids) {
  const study = useField('Set study area', ids, (project, id) => project.study.areaId === id, (draft, id, value) => {
    draft.study.areaId = value ? id : null
  })
  return <Switch label="Study area" checked={study.value} onChange={study.onChange} />
}

function TextRow({ ids }: Ids) {
  const text = useField('Set text', ids, (project, id) => {
    const feature = project.features[id]
    return feature?.type === 'text' ? feature.text : ''
  }, (draft, id, value) => {
    const feature = draft.features[id]
    if (feature?.type === 'text') feature.text = value
  })
  const holder = useRef<HTMLDivElement>(null)
  // A text just placed still says "Text": typing should replace it.
  useEffect(() => {
    if (ids.length !== 1 || text.value !== 'Text' || store.undoLabel() !== 'Add text') return
    const field = holder.current!.querySelector('textarea')!
    field.focus()
    field.select()
  }, [])
  return (
    <div ref={holder}>
      <TextField label="Text" lines={2} {...text} />
    </div>
  )
}

const Value = ({ label, children }: { label: string; children: string }) => (
  <Row label={label}>
    <span className="num">{children}</span>
  </Row>
)

/** The length of a line, or of a transit route that has one path; the area of a polygon. */
function Measures({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const paths = project.transitRoutes[id]?.directions.flatMap(({ patterns }) => patterns.map(({ path }) => path.featureId))
  const feature = project.features[paths ? (new Set(paths).size === 1 ? paths[0]! : '') : id]
  if (feature?.type === 'polygon') return <Value label="Area">{squareMiles(areaSqMi(feature.parts))}</Value>
  if (feature?.type !== 'line' && feature?.type !== 'route') return null
  return <Value label="Length">{miles(lengthMi(feature.path))}</Value>
}

function Notes({ ids, focus }: Ids & { focus: boolean }) {
  const notes = useField('Set notes', ids, (project, id) => (project.features[id] ?? project.transitRoutes[id])?.notes ?? '', (draft, id, value) => {
    const item = draft.features[id] ?? draft.transitRoutes[id]
    if (!item) return
    if (value) item.notes = value
    else delete item.notes
  })
  return (
    <div className="notes" ref={(holder) => { if (focus) holder?.querySelector('textarea')?.focus() }}>
      <Section title="Notes">
        <TextField label="Notes" hideLabel lines={3} {...notes} />
      </Section>
    </div>
  )
}

function StopRoutes({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const routes = usedBy(project).get(id)
  if (!routes) return null
  return (
    <Section title="Transit routes">
      {routes.map((routeId) => {
        const route = project.transitRoutes[routeId]!
        return (
          <button key={routeId} type="button" className="row" onClick={() => select([routeId])}>
            <Badge route={route} />
            <span className="row-name">{route.name}</span>
          </button>
        )
      })}
    </Section>
  )
}

const Actions = ({ items }: { items: MenuItem[] }) => (
  <>
    <MenuButton iconOnly icon={Ellipsis} label="More" items={items} />
    <IconButton icon={X} label="Close" onClick={() => select([])} />
  </>
)

function Single({ id }: { id: Id }) {
  const project = useProject((current) => current)
  // Set by "Add notes"; afterwards the field stays while it is being emptied.
  const [added, setAdded] = useState(false)
  // The menu offers to delete the chosen point.
  useView((current) => current.handle)
  const kind = kindOf(project, id)
  const item = itemOf(project, id)
  const drawn = project.features[id] ?? project.transitRoutes[id]
  if (!kind || !item) return null
  const ids = [id]
  const feature = project.features[id]
  const hasNotes = drawn?.notes !== undefined
  if (hasNotes && !added) setAdded(true)
  const items = itemMenu(ids)
  if (drawn && !hasNotes) items.splice(items.indexOf('line'), 0, { label: 'Add notes', icon: StickyNote, onSelect: () => setAdded(true) })
  return (
    <>
      <div className="details-head">
        <Mark kind={kind} item={item} />
        {/* A new field for each thing, so typing never carries over. */}
        <div className="details-name">
          <NameField id={id} />
        </div>
        <Actions items={items} />
      </div>
      <div className="details-body">
        {kind === 'transitRoute' && (
          <div className="c-section">
            <NumberRow ids={ids} />
            <div className="c-field">
              <ModeRow ids={ids} />
            </div>
            <Measures id={id} />
          </div>
        )}
        {feature && (
          <div className="c-section">
            {feature.type === 'point' && (
              <>
                <TypeRow ids={ids} />
                {feature.role === 'stop' && <StopCodeRow ids={ids} />}
              </>
            )}
            {feature.type === 'polygon' && <StudyRow ids={ids} />}
            {feature.type === 'text' && <TextRow ids={ids} />}
            <Measures id={id} />
          </div>
        )}
        {drawn && <LookSection ids={ids} />}
        {feature?.type === 'point' && feature.role === 'stop' && <StopRoutes id={id} />}
        {(added || hasNotes) && drawn && <Notes ids={ids} focus={added && !hasNotes} />}
      </div>
    </>
  )
}

const all = (project: Project, ids: readonly Id[], test: (project: Project, id: Id) => boolean) => ids.every((id) => test(project, id))

function Several({ ids }: Ids) {
  const project = useProject((current) => current)
  const routes = all(project, ids, (current, id) => id in current.transitRoutes)
  const points = all(project, ids, (current, id) => current.features[id]?.type === 'point')
  return (
    <>
      <div className="details-head">
        <h2>{ids.length} selected</h2>
        <Actions items={itemMenu(ids)} />
      </div>
      <div className="details-body">
        {(routes || points) && (
          <div className="c-section">
            {routes && <ModeRow ids={ids} />}
            {points && <TypeRow ids={ids} />}
          </div>
        )}
        <LookSection ids={ids} />
      </div>
    </>
  )
}

/** What is selected, in the right panel. */
export function Details({ ids }: Ids) {
  return ids.length === 1 ? <Single key={ids[0]} id={ids[0]!} /> : <Several ids={ids} />
}

