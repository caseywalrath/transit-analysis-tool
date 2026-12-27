// Which transit trip the commutes between cities, or between some polygons, have. Runs in the worker.
import { ridesOf, walksBetween, type Riding } from '../engines/byTransit.ts'
import { CHANGES_OF_TRIP, changeOfTrip, groupOf, ONE_SEAT, togetherIn, WALKED_MIN } from '../engines/connected.ts'
import { FEWEST, placeNames, type Pay } from '../engines/flows.ts'
import { buildNetwork, type DrawnPart } from '../engines/gtfs/network.ts'
import { distMi } from '../engines/paths.ts'
import { blocksInside, type Block } from '../engines/people.ts'
import { leavings, prepare, profileByRides, type Leaving, type Transfers } from '../engines/raptor.ts'
import type { FeedPart } from '../project/routes.ts'
import type { CommuteFlows, Connections, ConnectedPair, DayType, Id, LngLat, Minutes, Parts } from '../project/types.ts'
import { answering, CannotAnswer, isBoth, type Both } from './answering.ts'
import { commuteFlows, commutersIn, statesIn, unitName, yearsOf, type FlowsQuestion } from './commuteFlows.ts'
import type { Tools } from './near.ts'
import { secondsOnFoot, stopsAround } from './times.ts'
import { openParts } from './transit.ts'

export interface ConnectionsQuestion {
  /** Every city in it. Null between polygons. */
  within: Parts | null
  polygons: { id: Id; name: string; parts: Parts }[]
  minutes: number
  transit: { drawn: DrawnPart[]; feeds: FeedPart[]; day: DayType; from: Minutes; to: Minutes; mph: number; riding: Riding }
}
/** Between two times to leave, in seconds. As for a map of jobs within reach, since every block group is a start. */
const STEP = 300
/** More places where people start take longer than anyone waits. Greater Denver has 2,200. */
const MOST_STARTS = 6000
/** In map squares. Commutes between cities are about a whole region, and only census blocks are fetched for it. The seven counties around Denver have 608. */
const MOST_AREA = 1000

/** People of one block group who live in one city, or in the same polygons. `share` is their part of the commuters of the unit. */
interface Start { unit: number; share: number; at: LngLat; areas: number[] }
/** A block with jobs, and its part of those in its unit. */
interface Workplace { share: number; at: LngLat; areas: number[] }
interface Ridden { times: Leaving[]; transfers: Transfers; near: ReturnType<typeof stopsAround> }

export async function connections(question: ConnectionsQuestion | Both<ConnectionsQuestion>, pause: Tools['pause']): Promise<Connections> {
  // Only the transit differs between two networks.
  const asked = isBoth(question) ? [question.existing, question.proposed] : [question]
  const { within, polygons, minutes, transit: { from, to, mph, riding } } = asked.at(-1)!
  const area = within ?? polygons.flatMap(({ parts }) => parts)
  const { blocks, isInside, states, files, jobsAt } = await commutersIn(area, pause, MOST_AREA)

  // Which cities or polygons each block is in.
  const areas: { id: string; name: string }[] = polygons.map(({ id, name }) => ({ id, name }))
  const areasOf = new Map<Block, number[]>()
  if (within) {
    const known = new Map<string, number>()
    for (const block of isInside) {
      const file = files.get(block.geoid.slice(0, 2))
      const unit = file?.unitOf(block.geoid) ?? null
      if (unit === null) continue
      const [id, name] = file!.places[file!.placeOf[unit]!]!
      if (!known.has(id)) { known.set(id, areas.length); areas.push({ id, name }) }
      areasOf.set(block, [known.get(id)!])
    }
    const names = placeNames(areas.map(({ name }) => name), statesIn(areas.map(({ id, name }) => [id, name]), states))
    areas.forEach((one, i) => { one.name = names[i]! })
  } else polygons.forEach(({ parts }, i) => { for (const block of blocksInside(parts, blocks)) areasOf.set(block, [...areasOf.get(block) ?? [], i]) })
  await pause()

  // The people and the jobs of each unit, by where they are in it.
  const units = new Map<string, number>()
  const inUnit: Block[][] = []
  for (const block of blocks) {
    const file = files.get(block.geoid.slice(0, 2))
    const unit = file?.unitOf(block.geoid) ?? null
    if (unit === null) continue
    const name = unitName(file!, unit)
    const at = units.get(name) ?? units.size
    if (at === units.size) { units.set(name, at); inUnit.push([]) }
    inUnit[at]!.push(block)
  }
  const starts: Start[] = []
  const workplaces = inUnit.map((): Workplace[] => [])
  /** Without any residents, or jobs, in a unit, each of its blocks counts the same: people have moved there since the census. */
  const weights = (own: readonly Block[], of: (block: Block) => number) => { const all = own.reduce((sum, block) => sum + of(block), 0); return own.map((block) => (all > 0 ? of(block) / all : 1 / own.length)) }
  const middles = areas.map(() => ({ lng: 0, lat: 0, all: 0 }))
  inUnit.forEach((own, unit) => {
    const groups = new Map<string, Start>()
    const lived = weights(own, ({ pop }) => pop)
    weights(own, ({ geoid }) => jobsAt(geoid)).forEach((share, i) => {
      const block = own[i]!
      const inAreas = areasOf.get(block)
      if (!inAreas) return
      if (share > 0) workplaces[unit]!.push({ share, at: block.at, areas: inAreas })
      for (const one of inAreas) { const middle = middles[one]!; const all = block.pop + jobsAt(block.geoid); middle.lng += all * block.at[0]; middle.lat += all * block.at[1]; middle.all += all }
      if (!(lived[i]! > 0)) return
      const key = `${block.geoid.slice(0, 12)} ${inAreas.join()}`
      const start = groups.get(key)
      if (!start) return void groups.set(key, { unit, share: lived[i]!, at: [block.at[0] * lived[i]!, block.at[1] * lived[i]!], areas: inAreas })
      start.share += lived[i]!
      start.at = [start.at[0] + block.at[0] * lived[i]!, start.at[1] + block.at[1] * lived[i]!]
    })
    for (const { at: [lng, lat], ...start } of groups.values()) starts.push({ ...start, at: [lng / start.share, lat / start.share] })
  })
  const flows = flowsBetween(files, units, workplaces.map(({ length }) => length > 0))
  const wanted = starts.filter(({ unit }) => flows[unit]?.length)
  if (wanted.length > MOST_STARTS) throw new CannotAnswer('tooLarge')
  await pause()

  const [first, last, limit] = [from * 60, to * 60, minutes * 60]
  const networks: Ridden[] = []
  for (const { transit: { drawn, feeds, day } } of asked) {
    const opened = await openParts(feeds, pause)
    const network = buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn, day })
    await pause()
    networks.push({
      times: leavings(prepare(network), first, last, STEP, limit),
      transfers: walksBetween(network.stops, mph, riding.between), near: stopsAround(network.stops, mph, riding.toStop),
    })
  }
  // The stops near each workplace. Both ends of a commute are places, so the walk is the same at both.
  const around = networks.map(({ near }) => workplaces.map((own) => own.map(({ at }) => near(at, riding.toStop))))
  await pause()

  const [groups, most] = [ONE_SEAT + riding.transfers + 1, riding.transfers + 1]
  const none = (length: number): Record<Pay, number[]> => ({ all: Array(length).fill(0), low: Array(length).fill(0) })
  interface Sums { now: Record<Pay, number[]>; was: Record<Pay, number[]>; changed: Record<Pay, number[]> }
  const newSums = (): Sums => ({ now: none(groups), was: none(groups), changed: none(CHANGES_OF_TRIP.length) })
  const total = newSums()
  const pairs = new Map<number, Sums>()
  const isCompared = networks.length > 1
  const add = (sums: Sums, was: number, now: number, change: number | null, all: number, low: number) => {
    sums.now.all[now]! += all; sums.now.low[now]! += low
    if (!isCompared) return
    sums.was.all[was]! += all; sums.was.low[was]! += low
    if (change !== null) { sums.changed.all[change]! += all; sums.changed.low[change]! += low }
  }
  const rides = Array<number>(most).fill(Infinity)
  for (const { unit, share, at, areas: homes } of wanted) {
    const found: { home: boolean; times: Float64Array[] }[] = []
    for (const { times, transfers, near } of networks) {
      const access = near(at, riding.toStop)
      found.push({ home: access.length > 0, times: access.length ? await profileByRides(times, access, transfers, { maxSec: limit, ...ridesOf(riding) }, pause) : [] })
    }
    await pause()
    for (const { to: other, all, low } of flows[unit]!) {
      const own = workplaces[other]!
      for (let place = 0; place < own.length; place++) {
        const workplace = own[place]!
        const foot = secondsOnFoot(at, workplace.at, mph)
        const groupIn = (network: number): number => {
          const { home, times } = found[network]!
          const stops = around[network]![other]![place]!
          rides.fill(Infinity)
          if (home) for (const { stop, sec } of stops) for (let ride = 0; ride < most; ride++) { const time = times[ride]![stop]! + sec; if (time < rides[ride]!) rides[ride] = time }
          return groupOf({ foot, home, work: stops.length > 0, rides }, limit)
        }
        const now = groupIn(networks.length - 1)
        const was = isCompared ? groupIn(0) : now
        const change = changeOfTrip(was, now)
        const [some, fewer] = [all * share * workplace.share, low * share * workplace.share]
        add(total, was, now, change, some, fewer)
        for (const home of homes) for (const work of workplace.areas) {
          const key = home * areas.length + work
          let sums = pairs.get(key)
          if (!sums) pairs.set(key, sums = newSums())
          add(sums, was, now, change, some, fewer)
        }
      }
    }
  }

  const tidy = ({ all, low }: Record<Pay, number[]>): Record<Pay, number[]> => { const each = (jobs: number[]) => jobs.map((one) => Number(one.toFixed(1))); return { all: each(all), low: each(low) } }
  const kept = [...pairs].flatMap(([key, { now, was, changed }]): ConnectedPair[] => (togetherIn(now.all).all < FEWEST ? [] : [{ from: Math.floor(key / areas.length), to: key % areas.length, ...tidy(now), ...(isCompared && { before: tidy(was), changed: tidy(changed) }) }]))
  return {
    minutes, areas: areas.map((one, i) => ({ ...one, at: middleOf(i, middles[i]!, areasOf) })), pairs: kept.sort((a, b) => togetherIn(b.all).all - togetherIn(a.all).all),
    total: { ...tidy(total.now), ...(isCompared && { changed: tidy(total.changed) }) }, ...yearsOf(files, states),
    ...([...areasOf.values()].some(({ length }) => length > 1) && { overlap: true }), ...(isCompared && { before: { total: tidy(total.was) } }),
  }
}

/** The commutes from each unit to those with a workplace. One between two states is in the files of both, and counts from that of the home. */
function flowsBetween(files: Awaited<ReturnType<typeof commutersIn>>['files'], units: ReadonlyMap<string, number>, isWorked: readonly boolean[]): Record<Pay | 'to', number>[][] {
  const flows = isWorked.map((): Record<Pay | 'to', number>[] => [])
  for (const [state, file] of files) {
    const known = Array.from(file.placeOf, (_, unit) => units.get(unitName(file, unit)) ?? -1)
    const isOwn = Array.from(file.tractOf, (tract) => file.tracts[tract]!.startsWith(state))
    for (let i = 0; i < file.work.length; i++) {
      const [home, work] = [known[file.home[i]!]!, known[file.work[i]!]!]
      if (home >= 0 && work >= 0 && isOwn[file.home[i]!] && isWorked[work]) flows[home]!.push({ to: work, all: file.all[i]!, low: file.low[i]! })
    }
  }
  return flows
}
/** The block closest to the middle of its residents and jobs, so that it is inside. */
function middleOf(area: number, { lng, lat, all }: { lng: number; lat: number; all: number }, areasOf: ReadonlyMap<Block, readonly number[]>): LngLat {
  const own = [...areasOf].flatMap(([block, areas]) => (areas.includes(area) ? [block.at] : []))
  const middle: LngLat = all > 0 ? [lng / all, lat / all] : own[0] ?? [0, 0]
  let [best, least] = [middle, Infinity]
  for (const at of own) { const miles = distMi(at, middle); if (miles < least) [best, least] = [at, miles] }
  return [Number(best[0].toFixed(5)), Number(best[1].toFixed(5))]
}

export type CommutesQuestion = FlowsQuestion | ConnectionsQuestion | Both<ConnectionsQuestion>
/** Either question that Commute Flows asks. */
export const commutes = answering<CommutesQuestion, CommuteFlows | Connections>((question, pause) => ('year' in question ? commuteFlows(question, pause) : connections(question, pause)))
