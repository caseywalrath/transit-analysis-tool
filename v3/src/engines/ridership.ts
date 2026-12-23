// Riders on a weekday after a change, or of a new transit route: always a range. See docs/methods/ridership.md for where every
// number is from, and ridership-validation.md for how it was tested.

/** Riders. The middle is passed about as often as not. */
export interface Range { low: number; middle: number; high: number }
export const exactly = (value: number): Range => ({ low: value, middle: value, high: value })

/** How much of a change riders follow: 1 is all of it. From the weakest response to the strongest. */
export interface Elasticities {
  trips: Range
  /** Of likely riders near the stops. */
  nearby: Range
  /** Of minutes on the way. A longer ride takes riders away. */
  pace: Range
}
export const USUAL_ELASTICITIES: Elasticities = { trips: { low: 0.3, middle: 0.65, high: 1 }, nearby: { low: 0.3, middle: 0.65, high: 1 }, pace: { low: -0.2, middle: -0.4, high: -0.6 } }
/** Of the way from the middle to either end, what is left for several transit routes together: 0.5 to 0.8, as published. */
const SHARED = 3 / 7
const narrower = ({ low, middle, high }: Range): Range => ({ low: middle + (low - middle) * SHARED, middle, high: middle + (high - middle) * SHARED })

/** What is known of a transit route on a weekday. */
export interface RouteOnWeekday {
  trips: number
  /** Minutes of a mile. */
  pace: number | null
  /** Likely riders near its stops. */
  near: number
  demand: number
  isLoop: boolean
  isRail: boolean
}
const ratioOf = (before: number | null, after: number | null) => (before && after !== null ? after / before : 1)
/** Riders after a change, from those before. Null where nothing ran before. */
export function changed(riders: number, before: RouteOnWeekday, after: RouteOnWeekday, { trips, nearby, pace }: Elasticities = USUAL_ELASTICITIES): Range | null {
  if (!before.trips) return null
  const factors = [[ratioOf(before.trips, after.trips), trips], [ratioOf(before.near, after.near), nearby], [after.pace ? ratioOf(before.pace, after.pace) : 1, pace]] as const
  return factors.reduce<Range>((all, [ratio, { low, middle, high }]) => {
    // Beyond none, the strongest response is the lowest for less and the highest for more.
    const [a, b] = [ratio ** low, ratio ** high]
    return { low: all.low * Math.min(a, b), middle: all.middle * ratio ** middle, high: all.high * Math.max(a, b) }
  }, exactly(riders))
}
/** The same with the narrower range that holds for several together. */
export const changedTogether = (riders: number, before: RouteOnWeekday, after: RouteOnWeekday, { trips, nearby, pace }: Elasticities = USUAL_ELASTICITIES): Range | null =>
  changed(riders, before, after, { trips: narrower(trips), nearby: narrower(nearby), pace })
/** Whether a change of trips is beyond what the method was tested on. */
export const isLarge = (before: number, after: number): boolean => after > 0 && (after > before * 2 || after < before / 2)
/** Whether a transit route is so different that what it carried says little about it. */
export const isOtherKind = (before: RouteOnWeekday, after: RouteOnWeekday): boolean => before.isLoop !== after.isLoop || before.isRail !== after.isRail

// ---- A new transit route ----

/** One with a count. */
export interface Counted extends RouteOnWeekday { key: string; riders: number; hours: number }
export interface Peers {
  /** The most similar first. */
  peers: Counted[]
  /** Whether they are not like it: too few have the same path, one way around or both ways. */
  isMixed: boolean
  /** Whether hardly any has about its demand and frequency. */
  isFar: boolean
}
/** At most. */
export const PEERS = 8
export const FEWEST = 3
const least = (value: number) => Math.max(value, 1e-3)
const LIKE = [({ demand }: RouteOnWeekday) => Math.log(least(demand)), ({ trips }: RouteOnWeekday) => Math.log(least(trips))]
const spread = (values: readonly number[]) => {
  const middle = values.reduce((sum, value) => sum + value, 0) / values.length
  return Math.sqrt(values.reduce((sum, value) => sum + (value - middle) ** 2, 0) / values.length) || 1
}
/** The counted transit routes most like one in demand per acre and trips a day. Null when there are too few. */
export function peersOf(route: RouteOnWeekday, all: readonly Counted[]): Peers | null {
  const counted = all.filter(({ isRail, hours, trips }) => isRail === route.isRail && hours > 0 && trips > 0)
  const alike = counted.filter(({ isLoop }) => isLoop === route.isLoop)
  const isMixed = alike.length < FEWEST
  const from = isMixed ? counted : alike
  if (from.length < FEWEST || !route.trips) return null
  const spreads = LIKE.map((of) => spread(from.map(of)))
  const distance = (one: Counted) => LIKE.reduce((sum, of, i) => sum + ((of(one) - of(route)) / spreads[i]!) ** 2, 0)
  const peers = from.map((one) => ({ one, far: distance(one) })).sort((a, b) => a.far - b.far || (a.one.key < b.one.key ? -1 : 1)).slice(0, PEERS).map(({ one }) => one)
  const times = peers.map((one) => Math.max(...LIKE.map((of) => Math.exp(Math.abs(of(one) - of(route)))))).sort((a, b) => a - b)
  return { peers, isMixed, isFar: times[FEWEST - 1]! > 2 }
}
/** By how much the range of fewer peers grows, so that it holds as often as that of all. */
const WIDER: Record<number, number> = { 3: 0.4, 4: 0.2, 5: 0.15, 6: 0.1, 7: 0.1 }
/** A new transit route is no surer than half to twice its estimate, however alike its peers are: half of those launched fell outside what the peers say. */
const LAUNCH = 2
export const perHour = ({ riders, hours }: Counted): number => riders / hours
export function fromPeers(peers: readonly Counted[], hours: number): Range {
  const each = peers.map(perHour).sort((a, b) => a - b)
  const wider = 1 + (WIDER[each.length] ?? 0)
  const half = each.length >> 1
  const middle = each.length % 2 ? each[half]! : (each[half - 1]! + each[half]!) / 2
  return { low: Math.min(each[0]! / wider, middle / LAUNCH) * hours, middle: middle * hours, high: Math.max(each.at(-1)! * wider, middle * LAUNCH) * hours }
}

/**
 * Several together. What surprises about each partly cancels out, but not below what they have in common: the range that changes
 * follow, as published. `own` is the range of each alone.
 */
export function together(all: readonly { own: Range; shared?: Range | undefined }[]): Range {
  const sum = (of: (one: (typeof all)[number]) => number) => all.reduce((total, one) => total + of(one), 0)
  const middle = sum(({ own }) => own.middle)
  const off = (side: 'low' | 'high') => Math.sqrt(sum(({ own }) => (own[side] - own.middle) ** 2))
  const shared = (side: 'low' | 'high') => sum(({ own, shared: common }) => (common ? common[side] : own.middle))
  return { low: Math.max(sum(({ own }) => own.low), Math.min(middle - off('low'), shared('low'))), middle, high: Math.max(middle + off('high'), shared('high')) }
}
