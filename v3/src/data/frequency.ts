// The streets that transit routes run along, by how often something comes, those of all of them taken together. Runs in the worker.
import { partsAsHours, type Hours } from '../engines/frequency.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { simplify } from '../engines/paths.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import { sharedStreets, type StreetRun } from '../engines/sharedStreets.ts'
import { modeOfType } from '../project/modes.ts'
import { streetOf } from '../project/network.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import type { DayType, Frequencies, LngLat, ServiceMeasure } from '../project/types.ts'
import { answering, isBoth, type Both } from './answering.ts'
import type { Tools } from './near.ts'
import { openParts } from './transit.ts'

export interface FrequencyQuestion extends ServiceMeasure { drawn: StreetRun[]; feeds: FeedPart[]; day: DayType; /** When each part of the day starts, in minutes. */ parts: number[]; /** Otherwise the best of them. */ hours: Hours | null }

const DETAIL_FT = 10
const place = ([lng, lat]: LngLat): LngLat => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]
async function runsOf({ drawn, feeds, day, metric }: FrequencyQuestion, pause: Tools['pause']): Promise<StreetRun[]> {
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
        runs.push({ route: routeKey(layerId, id), way: String(way), kind, path: simplify(wayPath(feed, one), DETAIL_FT), starts: trips.map(({ start }) => start / 60), minutes, ...(days && { days }) })
      }))
    }
  }
  return runs
}
/** Two networks are worked out as one, so that both are on the same streets. */
export const frequency = answering(async (question: FrequencyQuestion | Both<FrequencyQuestion>, pause): Promise<Frequencies> => {
  const { proposed, existing } = isBoth(question) ? question : { proposed: question, existing: null }
  const before = existing ? (await runsOf(existing, pause)).map((run) => ({ ...run, isBefore: true })) : []
  const { hours, parts, metric, target } = proposed
  const allDay = metric === 'standard' || metric === 'frequency' ? undefined : metric
  const streets = await sharedStreets([...await runsOf(proposed, pause), ...before], hours ? [hours] : partsAsHours(parts), pause, { ...(allDay && { metric: allDay }), compare: !!existing })
  return {
    ...(metric && { metric }), ...(metric === 'standard' && target && { target }),
    streets: streets.map(({ miles, paths, ...street }) => ({ ...street, miles: Number(miles.toFixed(2)), paths: paths.map((path) => path.map(place)) })),
  }
})
