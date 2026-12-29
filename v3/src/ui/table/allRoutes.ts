// One table for the transit routes that are drawn and those of every feed.
import { openedFeed } from '../../feeds.ts'
import { adaOf, setAda } from '../../project/ada.ts'
import { rename } from '../../project/arrange.ts'
import { feedsIn, membershipOf, replacedIn, routeKey, setMembership } from '../../project/routes.ts'
import { setMode } from '../../project/transit.ts'
import type { AdaStatus, Membership, Mode, Project } from '../../project/types.ts'
import { store } from '../../session.ts'
import { ADA_OPTIONS } from '../details/ada.ts'
import { MODES } from '../details/modes.ts'
import { FEED_NETWORK_OPTIONS } from '../details/networks.ts'
import type { Writable, Write } from './feedTable.ts'

/** Its id is its key. A drawn one has no shape in a layer. */
export interface AnyRoute { id: string; number: string; name: string; source: string; mode: Mode; at: { layerId: string; shape: number } | null; isReplaced: boolean }

/** Drawn ones first, then feed by feed, as far as they have been read. */
export function anyRoutes(project: Project): AnyRoute[] {
  const drawn = project.order.flatMap((id): AnyRoute[] => {
    const route = project.transitRoutes[id]
    return route ? [{ id, number: route.number, name: route.name, source: 'Drawn', mode: route.mode, at: null, isReplaced: false }] : []
  })
  return [...drawn, ...feedsIn(project).flatMap((layer) => {
    const replaced = new Set(replacedIn(project, layer.id))
    return (openedFeed(layer)?.routes ?? []).map(({ id, number, name, mode }, shape): AnyRoute => ({ id: routeKey(layer.id, id), number, name, source: layer.name, mode, at: { layerId: layer.id, shape }, isReplaced: replaced.has(id) }))
  })]
}

export function anyRouteColumns(project: Project, rows: readonly AnyRoute[]): Writable<AnyRoute>[] {
  const byKey = new Map(rows.map((row) => [row.id, row]))
  const editable = (label: string, column: Omit<Writable<AnyRoute>, 'onEdit'> & { write: Write }): Writable<AnyRoute> => ({
    ...column,
    onEdit: (some, value) => store.edit(label, (draft) => { for (const row of some) if (column.canEdit?.(row) ?? true) column.write(draft, row.id, value) }),
  })
  const isDrawn = ({ at }: AnyRoute) => !at
  return [
    editable('Set number', { id: 'number', label: 'Number', width: 90, value: ({ number }) => number, edit: { kind: 'text' }, canEdit: isDrawn, write: (draft, id, value) => { const route = draft.transitRoutes[id]; if (route) route.number = String(value ?? '') } }),
    editable('Rename', { id: 'name', label: 'Name', width: 240, value: ({ name }) => name, edit: { kind: 'text' }, canEdit: isDrawn, write: (draft, id, value) => { if (draft.transitRoutes[id]) rename(draft, id, String(value ?? '')) } }),
    { id: 'source', label: 'Source', width: 160, value: ({ source }) => source },
    editable('Set mode', { id: 'mode', label: 'Mode', width: 140, value: ({ mode }) => mode, edit: { kind: 'choice', options: MODES }, canEdit: isDrawn, write: (draft, id, value) => { if (draft.transitRoutes[id]) setMode(draft, id, value as Mode) } }),
    editable('Set network', {
      id: 'network', label: 'Network', width: 170, value: ({ id }) => membershipOf(project, id) ?? 'none', edit: { kind: 'choice', options: FEED_NETWORK_OPTIONS },
      // One that is replaced is where its copies are not.
      canEdit: ({ isReplaced }) => !isReplaced, write: (draft, id, value) => { if (byKey.get(id)?.isReplaced === false) setMembership(draft, id, value === 'none' ? null : value as Membership) },
    }),
    editable('Set ADA paratransit', {
      id: 'ada', label: 'ADA paratransit', width: 140, value: ({ id, mode }) => adaOf(project, id, mode), edit: { kind: 'choice', options: ADA_OPTIONS },
      canEdit: ({ id }) => membershipOf(project, id) !== null, write: (draft, id, value) => { const row = byKey.get(id); if (row) setAda(draft, id, row.mode, value as AdaStatus) },
    }),
  ]
}
