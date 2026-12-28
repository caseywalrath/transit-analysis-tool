// Which transit trip the commutes between cities, or between some polygons, have. Runs in the worker.
import { edgeOfParts, edgeOfSpots } from '../engines/arrows.ts'
import { ridesOf, walksBetween, type Riding } from '../engines/byTransit.ts'
import { CHANGES_OF_TRIP, changeOfTrip, groupOf, ONE_SEAT, togetherIn, WALKED_MIN } from '../engines/connected.ts'
import { FEWEST, placeNames, type JobCount, type Pay } from '../engines/flows.ts'
import { buildNetwork, type DrawnPart } from '../engines/gtfs/network.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { boxesAround, grownBox } from './demand.ts'
import { blocksInside, type Block } from '../engines/people.ts'
import { leavings, lookAhead, prepare, profileByRides, type Leaving, type Transfers } from '../engines/raptor.ts'
import type { FeedPart } from '../project/routes.ts'
import type { CommuteFlows, Connections, ConnectedPair, DayType, Id, LngLat, Minutes, Parts } from '../project/types.ts'
import { answering, CannotAnswer, isBoth, type Both } from './answering.ts'
import { AROUND, commuteFlows, commutersIn, middleIn, statesIn, unitName, yearsOf, type FlowsQuestion } from './commuteFlows.ts'
import type { Tools } from './near.ts'
import { secondsOnFoot, stopsAround } from './times.ts'
import { openParts } from './transit.ts'

export interface ConnectionsQuestion {
  /** Every city in it. Null without any. */
  within: Parts | null
  /** Each as one place, beside those cities. */
  polygons: { id: Id; name: string; parts: Parts }[]
  minutes: number
  /** Without it, only how many commutes there are. */
  transit: { drawn: DrawnPart[]; feeds: FeedPart[]; day: DayType; from: Minutes; to: Minutes; mph: number; riding: Riding } | null
}
/** Between one area and every place around it, only for those who live there or for those who work there. */
export interface LinksAsked { side: 'work' | 'home'; area: { id: Id; name: string; parts: Parts }; minutes: number; transit: NonNullable<ConnectionsQuestion['transit']> }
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

/** `focus` is the place that every commute has to start or end in. */
export async function connections(question: ConnectionsQuestion | Both<ConnectionsQuestion>, pause: Tools['pause'], focus?: Pick<LinksAsked, 'side' | 'area'> & { region: Box[] }): Promise<Connections> {
  // Only the transit differs between two networks.
  const asked = isBoth(question) ? [question.existing, question.proposed] : [question]
  const { within, polygons, minutes, transit } = asked.at(-1)!
  const area = [...within ?? [], ...polygons.flatMap(({ parts }) => parts)]
  const { blocks, isInside, states, files, jobsAt } = await commutersIn(area, pause, MOST_AREA, focus?.region)
  // The tracts that the area cuts are whole, so what they have beyond it is part of the region too.
  if (focus) for (const block of blocks) isInside.add(block)

  // Which cities or polygons each block is in.
  const drawn = focus ? [focus.area] : polygons
  const areas: { id: string; name: string }[] = drawn.map(({ id, name }) => ({ id, name }))
  const areasOf = new Map<Block, number[]>()
  const put = (block: Block, at: number) => areasOf.set(block, [...areasOf.get(block) ?? [], at])
  drawn.forEach(({ parts }, i) => { for (const block of blocksInside(parts, blocks)) put(block, i) })
  if (within) {
    const known = new Map<string, number>()
    for (const block of polygons.length ? blocksInside(within, blocks) : isInside) {
      if (focus && areasOf.has(block)) continue
      const file = files.get(block.geoid.slice(0, 2))
      const unit = file?.unitOf(block.geoid) ?? null
      if (unit === null) continue
      const [id, name] = file!.places[file!.placeOf[unit]!]!
      if (!known.has(id)) { known.set(id, areas.length); areas.push({ id, name }) }
      put(block, known.get(id)!)
    }
    const cities = areas.slice(drawn.length)
    const names = placeNames(cities.map(({ name }) => name), statesIn(cities.map(({ id, name }) => [id, name]), states))
    cities.forEach((one, i) => { one.name = names[i]! })
  }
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
  inUnit.forEach((own, unit) => {
    const groups = new Map<string, Start>()
    const lived = weights(own, ({ pop }) => pop)
    weights(own, ({ geoid }) => jobsAt(geoid)).forEach((share, i) => {
      const block = own[i]!
      const inAreas = areasOf.get(block)
      if (!inAreas) return
      if (share > 0) workplaces[unit]!.push({ share, at: block.at, areas: inAreas })
      if (!(lived[i]! > 0)) return
      const key = `${block.geoid.slice(0, 12)} ${inAreas.join()}`
      const start = groups.get(key)
      if (!start) return void groups.set(key, { unit, share: lived[i]!, at: [block.at[0] * lived[i]!, block.at[1] * lived[i]!], areas: inAreas })
      start.share += lived[i]!
      start.at = [start.at[0] + block.at[0] * lived[i]!, start.at[1] + block.at[1] * lived[i]!]
    })
    for (const { at: [lng, lat], ...start } of groups.values()) starts.push({ ...start, at: [lng / start.share, lat / start.share] })
  })
  const { flows, living } = flowsBetween(files, units, workplaces.map(({ length }) => length > 0))
  /** All workers who live in each place, wherever they work. */
  const workers = areas.map((): JobCount => ({ all: 0, low: 0 }))
  for (const { unit, share, areas: homes } of starts) for (const home of homes) { workers[home]!.all += share * living[unit]!.all; workers[home]!.low += share * living[unit]!.low }
  const isHome = (homes: readonly number[]) => focus?.side !== 'work' || homes.includes(0)
  const isWork = (works: readonly number[]) => focus?.side !== 'home' || works.includes(0)
  const placed = () => areas.map((_, i) => {
    const own = [...areasOf].flatMap(([block, its]) => (its.includes(i) ? [block] : []))
    const at = middleIn(own, jobsAt)
    return { at, edge: drawn[i] ? edgeOfParts(at, drawn[i].parts) : edgeOfSpots(at, own.map((block) => block.at)) }
  })
  const hasOverlap = [...areasOf.values()].some(({ length }) => length > 1)
  const sumsOf = (pairs: Iterable<readonly [key: number, jobs: JobCount]>) => {
    const sums = areas.map(() => ({ out: { all: 0, low: 0 }, in: { all: 0, low: 0 }, within: { all: 0, low: 0 } }))
    const count = (to: JobCount, { all, low }: JobCount) => { to.all += all; to.low += low }
    for (const [key, jobs] of pairs) {
      const [home, work] = [Math.floor(key / areas.length), key % areas.length]
      if (home === work) count(sums[home]!.within, jobs)
      else { count(sums[home]!.out, jobs); count(sums[work]!.in, jobs) }
    }
    const each = ({ all, low }: JobCount): JobCount => ({ all: tenth(all), low: tenth(low) })
    return sums.map((sum) => ({ out: each(sum.out), in: each(sum.in), within: each(sum.within) }))
  }
  const answered = (pairs: ConnectedPair[], total: Connections['total'], sums: ReturnType<typeof sumsOf>): Connections => {
    const spots = placed()
    return { minutes, areas: areas.map((one, i) => ({ ...one, ...spots[i]!, workers: { all: tenth(workers[i]!.all), low: tenth(workers[i]!.low) }, sums: sums[i]! })), pairs: pairs.sort((a, b) => togetherIn(b.all).all - togetherIn(a.all).all), total, ...yearsOf(files, states), ...(hasOverlap && { overlap: true }) }
  }

  if (!transit) {
    const [counts, total] = [new Map<number, JobCount>(), { all: 0, low: 0 }]
    // The part of each unit's jobs in each place.
    const shares = workplaces.map((own) => { const by = new Map<number, number>(); for (const { share, areas: works } of own) for (const work of works) by.set(work, (by.get(work) ?? 0) + share); return { by, all: own.reduce((sum, { share }) => sum + share, 0) } })
    for (const { unit, share, areas: homes } of starts) for (const { to: other, all, low } of flows[unit] ?? []) {
      const { by, all: located } = shares[other]!
      total.all += all * share * located
      total.low += low * share * located
      for (const home of homes) for (const [work, part] of by) {
        const key = home * areas.length + work
        const sum = counts.get(key)
        if (sum) { sum.all += all * share * part; sum.low += low * share * part } else counts.set(key, { all: all * share * part, low: low * share * part })
      }
    }
    const pairs = [...counts].flatMap(([key, { all, low }]) => (all < FEWEST ? [] : [{ from: Math.floor(key / areas.length), to: key % areas.length, all: [tenth(all)], low: [tenth(low)] }]))
    return { ...answered(pairs, { all: [tenth(total.all)], low: [tenth(total.low)] }, sumsOf(counts)), isPlain: true }
  }

  const { from, to, mph, riding } = transit
  const wanted = starts.filter(({ unit, areas: homes }) => flows[unit]?.length && isHome(homes))
  if (wanted.length > MOST_STARTS) throw new CannotAnswer('tooLarge')
  await pause()

  const [first, last, limit] = [from * 60, to * 60, minutes * 60]
  const options = { maxSec: limit, ...ridesOf(riding) }
  const departures = Math.max(1, Math.ceil((last - first) / STEP))
  const networks: Ridden[] = []
  for (const { transit: own } of asked) {
    const { drawn, feeds, day } = own!
    const opened = await openParts(feeds, pause)
    const network = buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn, day })
    await pause()
    networks.push({
      times: leavings(prepare(network), first, last + lookAhead(options), STEP, limit),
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
      found.push({ home: access.length > 0, times: access.length ? await profileByRides(times, access, transfers, options, pause, departures) : [] })
    }
    await pause()
    for (const { to: other, all, low } of flows[unit]!) {
      const own = workplaces[other]!
      for (let place = 0; place < own.length; place++) {
        const workplace = own[place]!
        if (!isWork(workplace.areas)) continue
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
    ...answered(kept, { ...tidy(total.now), ...(isCompared && { changed: tidy(total.changed) }) }, sumsOf([...pairs].map(([key, { now }]) => [key, { all: togetherIn(now.all).all, low: togetherIn(now.low).all }]))),
    ...(isCompared && { before: { total: tidy(total.was) } }),
  }
}

/** The commutes from each unit to those with a workplace. One between two states is in the files of both, and counts from that of the home. */
function flowsBetween(files: Awaited<ReturnType<typeof commutersIn>>['files'], units: ReadonlyMap<string, number>, isWorked: readonly boolean[]) {
  const flows = isWorked.map((): Record<Pay | 'to', number>[] => [])
  /** Of each unit, to anywhere. */
  const living = isWorked.map((): JobCount => ({ all: 0, low: 0 }))
  for (const [state, file] of files) {
    const known = Array.from(file.placeOf, (_, unit) => units.get(unitName(file, unit)) ?? -1)
    const isOwn = Array.from(file.tractOf, (tract) => file.tracts[tract]!.startsWith(state))
    for (let i = 0; i < file.work.length; i++) {
      const [home, work] = [known[file.home[i]!]!, known[file.work[i]!]!]
      if (home < 0 || !isOwn[file.home[i]!]) continue
      living[home]!.all += file.all[i]!
      living[home]!.low += file.low[i]!
      if (work >= 0 && isWorked[work]) flows[home]!.push({ to: work, all: file.all[i]!, low: file.low[i]! })
    }
  }
  return { flows, living }
}
/** The part of the most map squares that a region may take, since the tracts at the edge of the area need some too. */
const ROOM = 0.8
/** Around the area as far as a calculation can look, up to 30 miles. */
function regionAround({ parts }: LinksAsked['area']): Box[] {
  const near = boxesAround(parts)
  return AROUND.map((miles) => near.map((box) => grownBox(box, miles))).find((boxes) => squaresForBoxes(boxes, 0.05).length <= MOST_AREA * ROOM) ?? []
}
const tenth = (value: number) => Number(value.toFixed(1))

export type CommutesQuestion = (FlowsQuestion & { links?: LinksAsked }) | ConnectionsQuestion | Both<ConnectionsQuestion>
/** Either question that Commute Flows asks. */
export const commutes = answering<CommutesQuestion, CommuteFlows | Connections>(async (question, pause) => {
  if (!('year' in question)) return connections(question, pause)
  const { links, ...asked } = question
  const found = await commuteFlows(asked, pause)
  if (!links) return found
  const { side, area, minutes, transit } = links
  return { ...found, links: await connections({ within: area.parts, polygons: [], minutes, transit }, pause, { side, area, region: regionAround(area) }) }
})
