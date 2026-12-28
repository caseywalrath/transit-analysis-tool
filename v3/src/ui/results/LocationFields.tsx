// The locations that Commute Flows is about: polygons, and cities, counties or the area around the network, which become polygons here.
import { Building2, Pentagon, X } from 'lucide-react'
import { useState } from 'react'
import { hullAround } from '../../engines/areas.ts'
import { openedFeed } from '../../feeds.ts'
import { addFeature } from '../../project/add.ts'
import { splitOf } from '../../project/flows.ts'
import { feedsIn, hasRoutes } from '../../project/routes.ts'
import { drawingsOf } from '../../project/transit.ts'
import { pointsOf } from '../../project/items.ts'
import type { FlowLines, Id, LngLat, Project } from '../../project/types.ts'
import { store } from '../../session.ts'
import { mapCommands } from '../../view.ts'
import { ChoiceField } from '../controls/Choice.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useTooltip } from '../controls/Tooltip.tsx'
import { useProject } from '../hooks.ts'
import { PlaceSearch, type FoundArea } from '../PlaceSearch.tsx'

const [NONE, NAMED, NETWORK] = ['', 'named', 'network']
/** How far from the stops and lines the area around the network ends. */
const AROUND_MI = 1
/** Where the transit of a project is. A feed that is still read has no stops yet. */
function placesOf(project: Project): LngLat[] {
  return [
    ...Object.values(project.transitRoutes).flatMap((route) => drawingsOf(route).flatMap((id) => (project.features[id] ? pointsOf(project.features[id]) : []))),
    ...feedsIn(project).flatMap((layer) => openedFeed(layer)?.stops.map(({ at }) => at) ?? []),
  ]
}
interface AddingProps {
  label: string
  value: string
  /** Of the list while nothing is chosen. */
  none: string
  /** Those that are there already. */
  without?: readonly Id[]
  onDraw: () => void
  onChange: (id: Id) => void
}
/** Only the edge of a new one shows, since the results are inside. `onChange` may edit the project too: both are one step to undo. */
function PolygonSelect({ label, value, none, without = [], onDraw, onChange }: AddingProps) {
  const project = useProject((current) => current)
  const [isSearching, setSearching] = useState(false)
  const polygons = project.order.flatMap((id) => { const one = project.features[id]; return one?.type === 'polygon' && !without.includes(id) ? [{ value: id, label: one.name }] : [] })
  const add = (area: FoundArea) => {
    setSearching(false)
    store.beginGesture('Add location')
    let id = ''
    store.edit('Add location', (draft) => { id = addFeature(draft, { type: 'polygon', look: { fill: 0 }, ...area }) })
    onChange(id)
    store.endGesture()
    // It can be far from what the map shows.
    mapCommands.send({ do: 'fit', ids: [id] })
  }
  const choose = (next: string) => {
    if (next === NAMED) return setSearching(true)
    setSearching(false)
    if (next === NETWORK) {
      const ring = hullAround(placesOf(project), AROUND_MI)
      if (ring.length) add({ name: 'Network area', parts: [[ring]] })
    } else if (next !== NONE) onChange(next)
  }
  return (
    <>
      <SelectField label={label} value={isSearching ? NAMED : value} onChange={choose} beside={<IconButton icon={Pentagon} label="Draw polygon" onClick={onDraw} />} options={[
        ...(value === NONE ? [{ value: NONE, label: none }] : []), ...polygons,
        { value: NAMED, label: 'City or county' }, ...(hasRoutes(project) ? [{ value: NETWORK, label: 'Around the network' }] : []),
      ]} />
      {isSearching && <div className="area-named"><PlaceSearch focus onFound={add} /></div>}
    </>
  )
}
export const LocationField = ({ value, ...props }: { value: Id | undefined; onDraw: () => void; onChange: (id: Id) => void }) => <PolygonSelect label="Location" value={value ?? NONE} none="None" {...props} />

export interface Locations { between: Id[]; split: Id[] }
/** Any number of them. Each is one place, or stands for the cities in it, as one alone always does. */
export function LocationsField({ between, split, onDraw, onChange }: Locations & { onDraw: () => void; onChange: (locations: Locations) => void }) {
  const project = useProject((current) => current)
  const meant = splitOf({ between, split })
  const others = (ids: readonly Id[], id: Id) => ids.filter((one) => one !== id)
  return (
    <>
      <PolygonSelect label="Locations" value={NONE} none="Add" without={between} onDraw={onDraw} onChange={(id) => onChange({ between: [...others(between, id), id], split })} />
      {between.length > 0 && (
        <ul className="chips" aria-label="Locations">
          {between.map((id) => {
            const name = project.features[id]?.name ?? ''
            const isSplit = meant.includes(id)
            return (
              <li key={id}>
                <span>{name}</span>
                <CitiesToggle name={name} isOn={isSplit} isFixed={between.length === 1} onClick={() => onChange({ between, split: isSplit ? others(split, id) : [...split, id] })} />
                <button type="button" aria-label={`Remove ${name}`} onClick={() => onChange({ between: others(between, id), split: others(split, id) })}><X size={14} strokeWidth={2} aria-hidden /></button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
function CitiesToggle({ name, isOn, isFixed, onClick }: { name: string; isOn: boolean; isFixed: boolean; onClick: () => void }) {
  const tooltip = useTooltip(isOn ? 'Each city in it' : 'As one place')
  return <button {...tooltip} type="button" aria-pressed={isOn} aria-disabled={isFixed || undefined} aria-label={`Each city in ${name}`} onClick={isFixed ? undefined : onClick}><Building2 size={14} strokeWidth={1.75} aria-hidden /></button>
}

const CHANGE = 'change' as const
const TRANSIT = [{ value: 'all', label: 'All' }, { value: 'with', label: 'With', full: 'With a transit trip' }, { value: 'without', label: 'Without', full: 'Without a transit trip' }] as const
/** Which commutes the arrows stand for. `undefined` is what changes, where two networks are compared. */
export const TransitField = ({ value, canChange, onChange }: { value: FlowLines | undefined; canChange?: boolean; onChange: (value: FlowLines | undefined) => void }) => (
  <ChoiceField<FlowLines | typeof CHANGE> label="Transit" value={value ?? (canChange ? CHANGE : 'without')} options={[...(canChange ? [{ value: CHANGE, label: 'Change' }] : []), ...TRANSIT]} onChange={(next) => onChange(next === CHANGE ? undefined : next)} />
)
