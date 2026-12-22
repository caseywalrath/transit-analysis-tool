import { Ellipsis, StickyNote, X } from 'lucide-react'
import { useState } from 'react'
import { ROUTE_COLORS } from '../../project/colors.ts'
import { itemOf, kindOf, usedBy } from '../../project/items.ts'
import { featureLook, routeLook } from '../../project/looks.ts'
import type { Id, Mode, PointFeature, Project } from '../../project/types.ts'
import { select } from '../../view.ts'
import { itemMenu } from '../actions.ts'
import { ColorField } from '../controls/ColorField.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton, type MenuItem } from '../controls/Menu.tsx'
import { Section } from '../controls/Section.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { TextField } from '../controls/TextField.tsx'
import { useProject } from '../hooks.ts'
import { Badge, Mark } from '../list/Mark.tsx'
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

function ColorRow({ ids }: Ids) {
  const color = useField<string>(
    'Set color',
    ids,
    (project, id) => (project.transitRoutes[id] ? routeLook(project.transitRoutes[id]).color : project.features[id] ? featureLook(project.features[id]).color : ''),
    (draft, id, value) => {
      const route = draft.transitRoutes[id]
      const feature = draft.features[id]
      if (route) route.color = value
      else if (feature) feature.look = { ...feature.look, color: value }
    },
  )
  return <ColorField label="Color" colors={ROUTE_COLORS} {...color} />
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
  return <TextField label="Text" lines={2} {...text} />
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
              <ColorRow ids={ids} />
            </div>
            <div className="c-field">
              <ModeRow ids={ids} />
            </div>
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
            <ColorRow ids={ids} />
          </div>
        )}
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
  const colored = all(project, ids, (current, id) => id in current.transitRoutes || id in current.features)
  return (
    <>
      <div className="details-head">
        <h2>{ids.length} selected</h2>
        <Actions items={itemMenu(ids)} />
      </div>
      <div className="details-body">
        {colored && (
          <div className="c-section">
            {routes && <ModeRow ids={ids} />}
            {points && <TypeRow ids={ids} />}
            <ColorRow ids={ids} />
          </div>
        )}
      </div>
    </>
  )
}

/** What is selected, in the right panel. */
export function Details({ ids }: Ids) {
  return ids.length === 1 ? <Single key={ids[0]} id={ids[0]!} /> : <Several ids={ids} />
}

