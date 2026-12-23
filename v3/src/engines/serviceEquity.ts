// Whether what a change takes and brings falls more on one group of residents than on everyone else. See docs/methods/service-equity.md.

/** Residents, and the trips of a week near them, each trip once for everyone it is near. */
export interface EquitySums { residents: number; before: number; after: number; lost: number; gained: number }
/** Trips are those near a place in each network. With one network, both are the same. */
export interface PlaceTrips { residents: number; before: number; after: number }
export function sumsOf<Place extends PlaceTrips>(places: readonly Place[], shareOf: (place: Place) => number = () => 1): EquitySums {
  const sums = { residents: 0, before: 0, after: 0, lost: 0, gained: 0 }
  for (const place of places) {
    const residents = place.residents * shareOf(place)
    const change = place.after - place.before
    sums.residents += residents
    sums.before += residents * place.before
    sums.after += residents * place.after
    sums[change < 0 ? 'lost' : 'gained'] += residents * Math.abs(change)
  }
  return sums
}
const lessOf = (all: EquitySums, some: EquitySums): EquitySums => Object.fromEntries(Object.entries(all).map(([key, value]) => [key, Math.max(0, value - some[key as keyof EquitySums])])) as unknown as EquitySums

/** `points`: how far a group's share of what changes may be from its share of residents. `ratio`: the least that its change may be of that of others. */
export interface EquityLimit { kind: 'points' | 'ratio'; value: number }
/** Trips near each resident. `change` is in percent, and null from nothing. */
export interface EachResident { before: number; after: number; change: number | null }
export interface Judged {
  /** Out of everyone, in percent. Null where nothing is lost, or nothing is gained. */
  share: { residents: number; before: number | null; after: number | null; lost: number | null; gained: number | null }
  /** In points: more of what is lost than its share of residents, and less of what is gained. */
  over: { lost: number | null; gained: number | null }
  each: { group: EachResident; others: EachResident }
  /** Below 1, the group does worse: it loses more, or gains less. Null where one loses and the other does not. */
  ratio: number | null
  /** By each kind of limit, whichever the policy uses. */
  isOver: Record<EquityLimit['kind'], (limit: number) => boolean>
}
const percentOf = (part: number, all: number) => (all > 0 ? (part / all) * 100 : null)
const eachOf = ({ residents, before, after }: EquitySums): EachResident =>
  ({ before: residents ? before / residents : 0, after: residents ? after / residents : 0, change: before > 0 ? ((after - before) / before) * 100 : null })
/** Less than anyone can tell, in percent or points: sums of the same figures differ in the last digits. */
const ALIKE = 1e-6
export function judged(everyone: EquitySums, group: EquitySums): Judged {
  const share = Object.fromEntries(Object.entries(everyone).map(([key, all]) => [key, percentOf(group[key as keyof EquitySums], all)])) as unknown as Judged['share']
  share.residents ??= 0
  const over = { lost: share.lost === null ? null : share.lost - share.residents, gained: share.gained === null ? null : share.residents - share.gained }
  const each = { group: eachOf(group), others: eachOf(lessOf(everyone, group)) }
  const [own, theirs] = [each.group.change, each.others.change].map((change) => (change === null ? null : Math.abs(change) < ALIKE ? 0 : change)) as [number | null, number | null]
  let ratio: number | null = null
  if (own !== null && theirs !== null) {
    if (own === 0 && theirs === 0) ratio = 1
    else if (own < 0 && theirs <= 0) ratio = Math.abs(theirs) / Math.abs(own)
    else if (own >= 0 && theirs > 0) ratio = own / theirs
  }
  return {
    share, over, each, ratio,
    isOver: {
      points: (limit) => [over.lost, over.gained].some((points) => points !== null && points > limit + ALIKE),
      ratio: (limit) => (ratio === null ? own !== null && theirs !== null && own < 0 && theirs > 0 : ratio < limit - ALIKE),
    },
  }
}
/** Trips near each resident of a group for each near every other, in one network. */
export function accessRatio(everyone: EquitySums, group: EquitySums): number | null {
  const [own, theirs] = [eachOf(group).after, eachOf(lessOf(everyone, group)).after]
  return theirs > 0 ? own / theirs : null
}
export const eachResident = (everyone: EquitySums, group: EquitySums) => ({ group: eachOf(group).after, others: eachOf(lessOf(everyone, group)).after })
