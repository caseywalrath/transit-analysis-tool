// The classes of transit routes in a project, and which one each is in. A class that nobody chose follows from its frequency.
import { classFor, forMode, missedBy, type Missed, type Standard, type Weekday } from '../engines/standards.ts'
import { newId } from './create.ts'
import { feedKey } from './routes.ts'
import type { FeedSource, Id, Mode, Project, RouteKey } from './types.ts'

/** To start from, in line with what agencies publish. */
const USUAL: Omit<Standard, 'id'>[] = [
  { name: 'Frequent', every: 15, from: 6 * 60, to: 22 * 60, perHour: 25 },
  { name: 'Local', every: 30, from: 6 * 60, to: 21 * 60, perHour: 15 },
  { name: 'Community', every: 60, from: 6 * 60, to: 19 * 60, perHour: 8 },
]
/** The usual ones first, then one more like the last. */
export function addStandards({ study }: Pick<Project, 'study'>): void {
  const last = study.standards?.at(-1)
  study.standards = last ? [...study.standards!, { ...last, id: newId(), name: `Class ${study.standards!.length + 1}` }] : USUAL.map((one) => ({ id: newId(), ...one }))
}
export function removeStandard(draft: Project, id: Id): void {
  const left = (draft.study.standards ?? []).filter((one) => one.id !== id)
  if (left.length) draft.study.standards = left
  else delete draft.study.standards
  for (const route of Object.values(draft.transitRoutes)) if (route.standard === id) delete route.standard
  for (const { source } of Object.values(draft.layers)) if (source.kind === 'feed') for (const [routeId, chosen] of Object.entries(source.standards ?? {})) if (chosen === id) chooseIn(source, routeId, null)
}

function chooseIn(source: FeedSource, routeId: string, standard: Id | null): void {
  const { [routeId]: _, ...others } = source.standards ?? {}
  const next = standard ? { ...others, [routeId]: standard } : others
  if (Object.keys(next).length) source.standards = next
  else delete source.standards
}
/** Null leaves it to its frequency. */
export function setStandard(draft: Project, key: RouteKey, standard: Id | null): void {
  const inFeed = feedKey(key)
  const source = inFeed && draft.layers[inFeed.layerId]?.source
  if (source && source.kind === 'feed') return chooseIn(source, inFeed.id, standard)
  const route = draft.transitRoutes[key]
  if (!route) return
  if (standard) route.standard = standard
  else delete route.standard
}

export interface Judged { standard: Standard; missed: Missed[] }
/** Null without standards for its mode, or without a weekday to judge. A class that someone chose stands, whatever its modes. */
export function judge({ study, layers, transitRoutes }: Pick<Project, 'study' | 'layers' | 'transitRoutes'>, key: RouteKey, weekday: Weekday, mode: Mode): Judged | null {
  const { standards = [] } = study
  const inFeed = feedKey(key)
  const source = inFeed && layers[inFeed.layerId]?.source
  const chosen = inFeed ? (source && source.kind === 'feed' ? source.standards?.[inFeed.id] : undefined) : transitRoutes[key]?.standard
  const standard = standards.find(({ id }) => id === chosen) ?? classFor(forMode(standards, mode), weekday.bands)
  return standard && { standard, missed: missedBy(standard, weekday) }
}
