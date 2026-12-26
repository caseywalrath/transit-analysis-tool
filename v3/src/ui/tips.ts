// What a setting or a method term means, in a sentence or two, shown on hover. Nothing here is written on the page itself.
import type { Tips } from './controls/tips.ts'

export const TRACT_TIP = 'Published for census tracts only. Each block group uses the rate of its tract, so this shows less local detail than the map suggests.'

export const ADA_TIPS: Tips = {
  Basis: 'Peak extent covers routes in service at either weekday peak. All service hours covers every route with trips.',
  Distance: 'How far the area reaches from bus routes and rail stations. The federal minimum is ¾ mile.',
  'Fill gaps to': 'Pockets up to this size, surrounded by the area, count as inside it.',
  'Out-of-service gap': 'Applies only when trips resume later, as on commuter or split routes. During a wait longer than this, the route’s corridor leaves the area. After the last trip, service simply ends.',
}
