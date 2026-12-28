// One polygon that an analysis is about. A city, a county or the area around the network becomes one here.
import { useState } from 'react'
import { hullAround } from '../../engines/areas.ts'
import { openedFeed } from '../../feeds.ts'
import { addFeature } from '../../project/add.ts'
import { feedsIn, hasRoutes } from '../../project/routes.ts'
import { drawingsOf } from '../../project/transit.ts'
import { pointsOf } from '../../project/items.ts'
import type { Id, LngLat, Project } from '../../project/types.ts'
import { store } from '../../session.ts'
import { SelectField } from '../controls/SelectField.tsx'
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
/** Only the edge of a new one shows, since the results are inside. `onChange` may edit the project too: both are one step to undo. */
export function PolygonField({ label, value = NONE, onChange }: { label: string; value: Id | undefined; onChange: (id: Id) => void }) {
  const project = useProject((current) => current)
  const [isSearching, setSearching] = useState(false)
  const polygons = project.order.flatMap((id) => { const one = project.features[id]; return one?.type === 'polygon' ? [{ value: id, label: one.name }] : [] })
  const add = (area: FoundArea) => {
    setSearching(false)
    store.beginGesture('Add area')
    let id = ''
    store.edit('Add area', (draft) => { id = addFeature(draft, { type: 'polygon', look: { fill: 0 }, ...area }) })
    onChange(id)
    store.endGesture()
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
      <SelectField label={label} value={isSearching ? NAMED : value} onChange={choose} options={[
        ...(value === NONE ? [{ value: NONE, label: 'None' }] : []), ...polygons,
        { value: NAMED, label: 'City or county' }, ...(hasRoutes(project) ? [{ value: NETWORK, label: 'Around the network' }] : []),
      ]} />
      {isSearching && <div className="area-named"><PlaceSearch focus onFound={add} /></div>}
    </>
  )
}
