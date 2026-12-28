// The trips of some transit routes along their paths, for the streets that they share. Runs in the worker.
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { simplify } from '../engines/paths.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import type { StreetRun } from '../engines/sharedStreets.ts'
import { modeOfType } from '../project/modes.ts'
import { streetOf } from '../project/network.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import type { DayType, ServiceMetric } from '../project/types.ts'
import type { Tools } from './near.ts'
import { openParts } from './transit.ts'

export interface RunsAsked {
  drawn: StreetRun[]
  feeds: FeedPart[]
  day: DayType
  /** Days of service are about the trips of every type of day. */
  metric?: ServiceMetric
}
const DETAIL_FT = 10
export async function runsOf({ drawn, feeds, day, metric }: RunsAsked, pause: Tools['pause']): Promise<StreetRun[]> {
  const runs = [...drawn]
  for (const { layerId, feed, dates, routeIds } of await openParts(feeds, pause)) {
    const only: Dates = { weekday: null, saturday: null, sunday: null, [day]: dates[day] }
    for (const id of routeIds) {
      await pause()
      const kind = streetOf(modeOfType(field(feed.routes.get(id)!, 'route_type')))
      waysIn(feed, id, metric === 'days' ? dates : only).forEach((ways, way) => ways.forEach((one) => {
        const days = metric === 'days' ? DAY_TYPES.filter((type) => one.days[type].length) : undefined
        const trips = days ? days.flatMap((type) => one.days[type]) : one.days[day]
        const minutes = trips.reduce((sum, { start, end }) => sum + end - start, 0) / Math.max(1, trips.length) / 60
        runs.push({ route: routeKey(layerId, id), way: String(way), kind, path: simplify(wayPath(feed, one), DETAIL_FT), starts: trips.map(({ start }) => start / 60), minutes, end: trips.reduce((last, { end }) => Math.max(last, end), 0) / 60, ...(days && { days }) })
      }))
    }
  }
  return runs
}
