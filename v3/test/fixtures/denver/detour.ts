// Two versions of the same bus. It keeps both stops and takes a one-mile detour at the same speed.
import { denver } from './servers.ts'
import { MI_PER_DEG, type LngLat } from '../../../src/engines/paths.ts'
import { removeItems } from '../../../src/project/arrange.ts'
import { duplicateItems } from '../../../src/project/duplicate.ts'
import { patternsOf } from '../../../src/project/transit.ts'

export function detour() {
  const own = denver()
  const was = Object.values(own.transitRoutes).find(({ number }) => number === '15')!
  removeItems(own, Object.keys(own.transitRoutes).filter((id) => id !== was.id))
  const is = own.transitRoutes[duplicateItems(own, [was.id], [0, 0])[0]!]!
  was.network = 'existing'
  delete is.network
  is.name = 'Colfax detour'
  own.study.pairs = { [is.id]: was.id }
  was.riders = { weekday: 1000 }
  // 40 trips of 25 minutes become 60 trips of 30 minutes. The extra 800 minutes cost $3,000.
  Object.assign(own.study.cost, { hours: 'revenue', perHour: 225, layover: { percent: 0 } })
  const [x, y] = [-104.987, 39.70]
  const start: LngLat = [x, y]
  const end: LngLat = [x, y + 5 / MI_PER_DEG]
  // The two cross streets together add one mile. Keep the northbound leg at a constant longitude.
  const width = (lat: number) => MI_PER_DEG * Math.cos(lat * Math.PI / 180)
  const east = x + 1 / (width(y) + width(end[1]))
  const stops = patternsOf(was)[0]!.stopIds
  const ids = [stops[0]!, stops.at(-1)!]
  for (const [i, id] of ids.entries()) Object.assign(own.features[id]!, { at: i ? end : start })
  for (const route of [was, is]) {
    route.speedMph = 12
    route.schedule.weekday = [{ from: 360, to: 960, everyMin: route === was ? 30 : 20 }]
    for (const pattern of patternsOf(route)) {
      pattern.stopIds = ids.slice()
      const drawing = own.features[pattern.path.featureId]!
      if (drawing.type !== 'route' && drawing.type !== 'line') throw new Error('Expected a path')
      drawing.path = route === was ? [start, end] : [start, [east, y], [east, end[1]], end]
    }
  }
  return { own, was, is }
}
