// The streets that transit routes run along, by how often something comes, those of all of them taken together. Runs in the worker.
import { partsAsHours, type Hours } from '../engines/frequency.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { simplify } from '../engines/paths.ts'
import { sharedStreets, type StreetRun } from '../engines/sharedStreets.ts'
import { modeOfType } from '../project/modes.ts'
import { streetOf } from '../project/network.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import type { DayType, Frequencies, LngLat } from '../project/types.ts'
import { answering } from './answering.ts'
import { openParts } from './transit.ts'

export interface FrequencyQuestion { drawn: StreetRun[]; feeds: FeedPart[]; day: DayType; /** When each part of the day starts, in minutes. */ parts: number[]; /** Otherwise the best of them. */ hours: Hours | null }

const DETAIL_FT = 10
const place = ([lng, lat]: LngLat): LngLat => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]
export const frequency = answering(async ({ drawn, feeds, day, parts, hours }: FrequencyQuestion, pause): Promise<Frequencies> => {
  const runs = [...drawn]
  for (const { layerId, feed, dates, routeIds } of await openParts(feeds, pause)) {
    const only: Dates = { weekday: null, saturday: null, sunday: null, [day]: dates[day] }
    for (const id of routeIds) {
      await pause()
      const kind = streetOf(modeOfType(field(feed.routes.get(id)!, 'route_type')))
      waysIn(feed, id, only).forEach((ways, way) => ways.forEach((one) => {
        const trips = one.days[day]
        const minutes = trips.reduce((sum, { start, end }) => sum + end - start, 0) / Math.max(1, trips.length) / 60
        runs.push({ route: routeKey(layerId, id), way: String(way), kind, path: simplify(wayPath(feed, one), DETAIL_FT), starts: trips.map(({ start }) => start / 60), minutes })
      }))
    }
  }
  const streets = await sharedStreets(runs, hours ? [hours] : partsAsHours(parts), pause)
  return { streets: streets.map(({ miles, paths, ...street }) => ({ ...street, miles: Number(miles.toFixed(2)), paths: paths.map((path) => path.map(place)) })) }
})
