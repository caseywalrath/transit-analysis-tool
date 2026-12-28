// What the project list shows.
import { parentArea, studyAreas } from './studyAreas.ts'
import { isZone } from './microtransit.ts'
import { itemOf, kindOf, nameOf, usedBy, type Item, type Kind } from './items.ts'
import type { Id, Project } from './types.ts'

/** What the list says about a transit route of a feed. Its id is its key. */
export interface FeedRouteItem { id: string; name: string; number: string; color: string; hidden: boolean; isReplaced: boolean }
/** What the list says about something named in a layer from OpenStreetMap. A transit route there may be several shapes. */
export interface PlaceItem { id: string; name: string; color: string; hidden: boolean; shapes: readonly number[]; isLine: boolean }
export type RowKind = Kind | 'feedRoute' | 'place'
/** A part of a layer, which is chosen and hidden through its layer. */
export const isPart = (kind: RowKind): boolean => kind === 'feedRoute' || kind === 'place'
export interface Row {
  id: string
  kind: RowKind
  item: Item | FeedRouteItem | PlaceItem
  /** Of a group, the transit routes of a feed and the places of a layer. */
  members?: Row[]
}
export type SectionId = 'studyAreas' | 'results' | 'transitRoutes' | 'zones' | 'features' | 'layers'
export interface Section { id: SectionId; rows: Row[] }

/** All the sections in their fixed order. Drawings and stops of a transit route are left out: it stands for them. */
export function sections(project: Project): Section[] {
  const used = usedBy(project)
  const rows: Record<SectionId, Row[]> = { studyAreas: [], results: [], transitRoutes: [], zones: [], features: [], layers: [] }
  const parents = new Map(studyAreas(project).map(item => [item.id, { id: item.id, kind: 'feature' as const, item, members: [] as Row[] }]))
  const groups = new Map<Id, Row & { members: Row[] }>()
  const top: Row[] = []
  for (const id of project.order) {
    const kind = kindOf(project, id)
    const item = itemOf(project, id)
    if (!kind || !item || used.has(id)) continue
    if (parents.has(id)) continue
    const result = project.results[id]
    const parent = result && parents.get(parentArea(project, result) ?? '')
    if (parent) { parent.members.push({ id, kind, item }); continue }
    if (kind === 'group') {
      const row = groups.get(id) ?? { id, kind, item, members: [] }
      groups.set(id, row)
      top.push(row)
      continue
    }
    const groupId = 'groupId' in item ? item.groupId : undefined
    if (!groupId) { top.push({ id, kind, item }); continue }
    const group = groups.get(groupId) ?? { id: groupId, kind: 'group' as const, item: project.groups[groupId]!, members: [] }
    groups.set(groupId, group)
    group.members.push({ id, kind, item })
  }
  rows.studyAreas = [...parents.values()].map(row => row.members.length ? row : { id: row.id, kind: row.kind, item: row.item })
  for (const row of top) {
    // Everything in it may be drawings or stops of transit routes.
    if (row.members && !row.members.length) continue
    const own = row.members ?? [row]
    const lead = row.kind === 'group' ? (own.some(({ kind }) => kind === 'transitRoute') ? 'transitRoute' : 'feature') : row.kind
    rows[lead === 'result' ? 'results' : lead === 'transitRoute' ? 'transitRoutes' : lead === 'layer' ? 'layers' : own.every(({ id }) => isZone(project, id)) ? 'zones' : 'features'].push(row)
  }
  return (Object.keys(rows) as SectionId[]).map((id) => ({ id, rows: rows[id] }))
}

/** Ids as the list shows them from top to bottom, members after their group. */
export const listedOrder = (project: Project): Id[] =>
  sections(project).flatMap(({ rows }) => rows.flatMap(({ id, members = [] }) => [id, ...members.map((row) => row.id)]))

/** Everything whose name, number or stop code contains the text, including drawings and stops of transit routes. Names that start with it come first. */
export function search(project: Project, text: string): Row[] {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return []
  const found: { row: Row; starts: boolean }[] = []
  for (const id of project.order) {
    const kind = kindOf(project, id)
    const item = itemOf(project, id)
    if (!kind || !item) continue
    const names = [nameOf(item), item.name, 'stopCode' in item ? item.stopCode ?? '' : ''].map((name) => name.toLowerCase())
    if (names.some((name) => name.includes(wanted))) found.push({ row: { id, kind, item }, starts: names.some((name) => name.startsWith(wanted)) })
  }
  return [...found.filter(({ starts }) => starts), ...found.filter(({ starts }) => !starts)].map(({ row }) => row)
}
