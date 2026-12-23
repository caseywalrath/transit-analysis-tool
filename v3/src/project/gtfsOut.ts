// Drawn transit routes as what a GTFS feed says about them.
import { drawnTrips } from '../engines/gtfs/drawn.ts'
import type { FeedOut } from '../engines/gtfs/write.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import { patternOut } from './network.ts'
import { TYPES } from './modes.ts'
import type { FeedDetails, Project, TransitRoute } from './types.ts'

/** Dates are compact in a feed: YYYYMMDD. */
export function feedOut(project: Pick<Project, 'features'>, routes: readonly TransitRoute[], { start, end, ...agency }: FeedDetails): FeedOut {
  const out = routes.map((route) => ({
    number: route.number, name: route.name, type: Number(TYPES[route.mode]), color: route.color,
    patterns: route.directions.flatMap(({ id, patterns }) => patterns.map((pattern) => patternOut(project, route, id, pattern, DAY_TYPES))),
  }))
  const used = new Set(out.flatMap(({ patterns }) => patterns.flatMap(({ stops }) => stops.map(({ id }) => id))))
  const stops = [...used].flatMap((id) => { const point = project.features[id]; return point?.type === 'point' ? [{ id, name: point.name, code: point.stopCode ?? '', at: point.at }] : [] })
  return { agency, start: start.replaceAll('-', ''), end: end.replaceAll('-', ''), routes: out, stops }
}

/** Whether it has a trip between two stops. Others are not in a feed. */
export const canRun = (project: Pick<Project, 'features'>, route: TransitRoute): boolean =>
  route.directions.some(({ id, patterns }) => patterns.some((pattern) => DAY_TYPES.some((day) => drawnTrips('', [patternOut(project, route, id, pattern, [day])], day).length)))
