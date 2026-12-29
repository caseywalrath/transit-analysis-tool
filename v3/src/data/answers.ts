// Works out an analysis. Each question holds everything its answer depends on, so the same question always has the same answer.
// Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { reachedByTransit, ridesOf, walksBetween, type Riding } from '../engines/byTransit.ts'
import { reversed } from '../engines/trips.ts'
import type { Circle } from '../engines/circles.ts'
import { CHANGES, changedAreas } from '../engines/changedAreas.ts'
import { beyond, joinAreas, rounded, sharedBy } from '../engines/clip.ts'
import { buildNetwork, type DrawnPart } from '../engines/gtfs/network.ts'
import { areasClose, blocksInside, cutAreas, homesInside, sharesInside, sumOf, type Block, type CensusArea, type Counts, type Figure } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { CELLS, groupsInside, profileOf, shadesOf, shareCells, TRACT_CELLS, type Profile, type Inside } from '../engines/profile.ts'
import { lookAhead, prepare } from '../engines/raptor.ts'
import type { Delays } from '../engines/streets.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { FeedPart } from '../project/routes.ts'
import { serviceLevels } from '../project/serviceLevels.ts'
import type { AreaProfile, Coverage, DayType, LngLat, Minutes, Parts, Reach, Reached, StopKey } from '../project/types.ts'
import { answering, CannotAnswer, comparing, tidyNumber } from './answering.ts'
import { areasNear, blocksNear, residentsOf, surveyOf } from './census.ts'
import { grown, growthNear, growthOf } from './forecast.ts'
import { jobsByArea, jobsIn } from './jobs.ts'
import { livingNear, MOST_SQUARES } from './living.ts'
import { areasAround, FAILED, jobsInside, joinedOf, nullWhenRefused, piecesOf, residentsIn, type Measured, type Tools } from './near.ts'
import { boxesOver, overTimeOf } from './overTime.ts'
import { mappedBy, type ProfileGeography } from './profileMap.ts'
import { boxOf } from './squares.ts'
import { levelArounds, type LevelsAsked } from './serviceNear.ts'
import { aroundsOf, openParts, placesIn, type FeedStops, type NearFeeds } from './transit.ts'

export interface ProfileQuestion {
  /** What is around each. Null for those of feeds. */
  things: { id: string; around: Around | null }[]
  feeds: NearFeeds | null
  ways: Ways
  census: CensusAsked
  overTime?: true
  /** What the map is divided into. Otherwise it is of the census areas. */
  geography?: ProfileGeography
}
export interface CoverageQuestion extends LevelsAsked {
  /** What the percentages are of. */
  area: Parts | null
  ways: Ways
  census: CensusAsked
}
export interface ReachQuestion {
  /** Where people start, or with `to` where they go. `at` is null for the stops of feeds. */
  places: { id: StopKey; at: LngLat | null }[]
  /** The period of `transit` is then when they arrive. */
  to?: true
  stops: FeedStops[]
  /** How far a walk takes them. */
  limits: { minutes: number; miles: number }[]
  /** Otherwise all of the time goes to that walk. */
  transit: { drawn: DrawnPart[]; feeds: FeedPart[]; day: DayType; from: Minutes; to: Minutes; mph: number; riding: Riding; /** Not what is as near on foot. */ only?: true } | null
  delays: Delays
  ways: Ways
  census: CensusAsked
}

export const nobody = (...years: number[]): Figure => ({ value: 0, years, areas: 0 })

/** The census around some areas, and how to count in any part of it. `boxes` are for one long area, most of whose surroundings are not near it. */
export async function fieldOf(parts: Parts, census: CensusAsked, pause: Tools['pause'], boxes: readonly Box[] = parts.map(([outer]) => boxOf(outer!))) {
  const { level, year, partial } = census
  if (squaresForBoxes([...boxes], 0.05).length > MOST_SQUARES) throw new CannotAnswer('tooLarge')
  const [areas, blocks] = await Promise.all([areasNear[level](boxes, pause), blocksNear(boxes, pause)])
  await pause()
  const [residents, growth] = await Promise.all([
    residentsOf(areas.map(({ geoid }) => geoid), level, year),
    // Of whole census areas, which the map shows.
    growthNear([...boxes, ...census.future ? areasClose(parts, areas).map((area) => boxOf(area.parts.flatMap(([outer]) => outer!))) : []], census, pause),
  ])
  const share = (pieces: Parts, inside: readonly Block[], within?: Parts, some: readonly CensusArea[] = areas) => sharesInside(pieces, some, inside, partial, within)
  /** The same for households. By land or whole, they are as residents are. */
  const both = (inside: readonly Block[], shares: ReadonlyMap<string, number>): Inside => ({ residents: shares, homes: partial === 'residents' ? homesInside(areas, inside, shares) : shares })
  return {
    areas, blocks, share, both, growth,
    livedIn: (geoid: string) => residents.get(geoid)?.value,
    residents: (pieces: Parts, inside: readonly Block[], within?: Parts, shares = share(pieces, inside, within)): Figure => {
      // Where there is a census but none of it is near, nobody is.
      return grown(areas.length && !shares.size ? nobody(year) : residentsIn(shares, areas, residents, year), 'residents', inside, growth)
    },
    jobs: async (inside: readonly Block[]): Promise<Figure> => grown(await jobsInside(inside, blocks.length > 0).catch((error: unknown) => nullWhenRefused(error) ?? FAILED), 'jobs', inside, growth),
  }
}
const walkedOf = ({ streetsFrom, far }: Measured) => ({ streetsFrom, far })

export const areaProfile = answering(async ({ things: asked, feeds, ways, census, overTime, geography }: ProfileQuestion, pause): Promise<AreaProfile | null> => {
  const inFeeds = feeds ? await aroundsOf(feeds, pause) : new Map<string, Around>()
  const things = asked.flatMap(({ id, around }) => { const own = around ?? inFeeds.get(id); return own ? [{ id, around: own }] : [] })
  const measured = await areasAround(things.map(({ around }) => around), ways, pause)
  if (!measured) return null
  const all = piecesOf(measured.areas)
  const field = await fieldOf(all, census, pause, overTime || geography?.kind === 'hex' ? boxesOver(all) : undefined)
  const cut = overTime || geography ? [] : cutAreas(all, field.areas)
  await pause()
  const within = blocksInside(all, field.blocks)
  const whole = field.both(within, field.share(all, within))
  const near = [...new Set([...cut.map(({ area }) => area.geoid), ...whole.residents.keys(), ...whole.homes.keys()])]
  const surveys = {
    areas: await surveyOf(near, census.level, census.year, CELLS),
    tracts: await surveyOf([...new Set(near.map((geoid) => geoid.slice(0, 11)))], 'tract', census.year, TRACT_CELLS),
  }
  const look = async (pieces: Parts): Promise<{ profile: Profile; counts: Counts }> => {
    await pause()
    const inside = blocksInside(pieces, field.blocks)
    const [residents, jobs] = [field.residents(pieces, inside), await field.jobs(inside)]
    const work = jobs.value === null ? null : await jobsIn(inside.map(({ geoid }) => geoid))
    const sqMi = areaSqMi(joinAreas(pieces))
    const profile = profileOf(field.both(inside, field.share(pieces, inside)), surveys, work ?? { jobs: jobs.value }, sqMi)
    return { profile: tidy(field.growth ? withCounts(profile, residents.value, jobs.value, sqMi) : profile), counts: { residents, jobs } }
  }
  const { profile: total, counts } = await look(all)
  const each: AreaProfile['each'] = {}
  for (const [i, { id }] of things.entries()) each[id] = things.length === 1 ? total : (await look(piecesOf([measured.areas[i]!]))).profile
  if (overTime) return { ...walkedOf(measured), total, each, counts, areas: [], over: await overTimeOf(all, field.blocks, within, areaSqMi(joinAreas(all)), census, pause) }
  if (geography) return { ...walkedOf(measured), total, each, counts, areas: (await mappedBy(all, geography, field, census, pause)).map((one) => ({ ...one, parts: rounded(one.parts), values: tidyShades(one.values) })) }
  const jobs = await jobsByArea(cut.map(({ area }) => area.geoid)).catch(nullWhenRefused)
  await pause()
  return {
    ...walkedOf(measured), total, each, counts,
    areas: cut.map(({ area, parts }) => {
      const sqMi = areaSqMi(area.parts)
      const values = shadesOf(area.geoid, surveys, jobs?.get(area.geoid), sqMi)
      const own = field.growth ? blocksOf([area], field.blocks) : []
      const households = (now: number | null | undefined, later: number | null) => (now && later !== null && values.residentDensity ? now * (later / values.residentDensity) : now ?? null)
      const perSqMi = (value: number | null | undefined, of: 'residents' | 'jobs') => (value === null || value === undefined || !(sqMi > 0) ? value ?? null : Math.max(0, value + growthOf(own, field.growth, of) / sqMi))
      const residentDensity = perSqMi(values.residentDensity, 'residents')
      return { geoid: area.geoid, parts: rounded(parts), values: tidyShades({ ...values, residentDensity, jobDensity: perSqMi(values.jobDensity, 'jobs'), householdDensity: households(values.householdDensity, residentDensity) }) }
    }),
  }
})
/** The same with other residents and jobs, in households as large as those of today. Shares stay those of today. */
function withCounts(profile: Profile, residents: number | null, jobs: number | null, sqMi: number): Profile {
  const per = (value: number | null) => ({ value: value === null || !(sqMi > 0) ? null : value / sqMi })
  const [homes, today] = [profile.households!.value, profile.residents!.value]
  // Today's survey numerators cannot be presented as forecast counts.
  const projected = Object.fromEntries(Object.entries(profile).filter(([key]) => !key.endsWith('Count')))
  return { ...projected, residents: { value: residents }, jobs: { value: jobs }, households: { value: homes && today && residents !== null ? homes * (residents / today) : homes }, residentDensity: per(residents), jobDensity: per(jobs) }
}
const tidy = (profile: Profile): Profile => Object.fromEntries(Object.entries(profile).map(([id, { value, margin }]) => [id, { value: value === null ? null : tidyNumber(value), ...(margin !== undefined && { margin: tidyNumber(margin) }) }]))
const tidyShades = (shades: Record<string, number | null>) => Object.fromEntries(Object.entries(shades).map(([id, value]) => [id, value === null ? null : Number(value.toPrecision(5))]))

/** Residents and households of these kinds, by their figures in the area profile. */
const GROUPS = ['minority', 'poverty', 'noVehicle', 'over64', 'under18']
/** What is of each class or a better one, with the census blocks counted there, for comparing. */
export interface Upto { parts: Parts; blocks: ReadonlySet<string> }
export const idsOf = (blocks: readonly Block[]): ReadonlySet<string> => new Set(blocks.map(({ geoid }) => geoid))
interface Covered { answer: Omit<Coverage, 'parts'>; classes: Upto[] }
async function covered({ area, ways, census, ...asked }: CoverageQuestion, pause: Tools['pause']): Promise<Covered | null> {
  const routes = await levelArounds(asked, pause)
  const measured = await areasAround(routes.flatMap(({ bands }) => bands), ways, pause)
  if (!measured) return null
  const within = area ?? undefined
  const classes = serviceLevels(asked).best.map((_, i) => i)
  const near = routes.map(({ id, every }, i) => {
    const bands = measured.areas.slice(i * classes.length, (i + 1) * classes.length)
    return { id, every, bands, pieces: piecesOf(bands) }
  })
  const pieces = [...new Set(near.flatMap((route) => route.pieces))]
  const field = await fieldOf(area ?? pieces, census, pause)
  const blocks = area ? blocksInside(area, field.blocks) : [...field.blocks]
  const survey = await surveyOf(field.areas.map(({ geoid }) => geoid), census.level, census.year, shareCells(GROUPS))
  const count = async (some: Parts, inside: readonly Block[]): Promise<{ counts: Counts; groups: (number | null)[] }> => {
    await pause()
    if (!some.length) return { counts: { residents: nobody(), jobs: nobody() }, groups: GROUPS.map(() => 0) }
    const shares = field.share(some, inside, within)
    const residents = field.residents(some, inside, within, shares)
    // Those who come are like those of today.
    const today = field.growth && residents.value !== null ? sumOf(shares, field.livedIn) : 0
    const more = today > 0 ? residents.value! / today : 1
    return { counts: { residents, jobs: await field.jobs(inside) }, groups: groupsInside(field.both(inside, shares), survey, GROUPS).map((one) => (one === null ? null : tidyNumber(one * more))) }
  }
  const all = await count(pieces, blocksInside(pieces, blocks))
  const alone = await aloneIn(near, pieces, blocks, field, within, pause)
  const answers: Coverage['routes'] = {}
  for (const [i, route] of near.entries()) {
    const inside = blocksInside(route.pieces, blocks)
    await pause()
    answers[route.id] = {
      every: route.every, alone: all.counts.residents.value === null ? null : alone[i]!,
      ...(route.pieces.length ? { residents: field.residents(route.pieces, inside, within), jobs: await field.jobs(inside) } : { residents: nobody(), jobs: nobody() }),
    }
  }
  const upTo: Awaited<ReturnType<typeof count>>[] = []
  const joined: Upto[] = []
  for (const at of classes) {
    await pause()
    // Without any of its own, a class is as the one before.
    const isEmpty = !near.some(({ bands }) => bands[at]!.circles.length || bands[at]!.parts.length)
    const some = near.flatMap(({ bands }) => bands.slice(0, at + 1))
    const own = piecesOf(some)
    const inside = blocksInside(own, blocks)
    upTo.push(at === classes.length - 1 ? all : isEmpty && at ? upTo.at(-1)! : await count(own, inside))
    joined.push(isEmpty ? joined.at(-1) ?? { parts: [], blocks: new Set() } : { parts: area ? sharedBy(joinedOf(some), area) : joinedOf(some), blocks: idsOf(inside) })
  }
  const everyone = area && await count(area, blocks)
  const { metric, target } = asked
  return { classes: joined, answer: {
    ...(metric && { metric }), ...(metric === 'standard' && target && { target }), ...walkedOf(measured), near: upTo.map(({ counts }) => counts), whole: everyone && everyone.counts,
    groups: GROUPS.flatMap((id, i) => (all.groups[i] === null ? [] : [{ id, near: upTo.map(({ groups }) => groups[i] ?? 0), whole: everyone ? everyone.groups[i] ?? null : null }])),
    routes: answers,
  } }
}
/** Each without the ones before it. */
const apart = (all: readonly Pick<Upto, 'parts'>[]) => all.map(({ parts }, i) => (parts === all[i - 1]?.parts ? [] : beyond(parts, all[i - 1]?.parts ?? [])))
export const coverage = comparing(covered, async ({ answer, classes }, before, { area, census }, pause): Promise<Coverage> => {
  if (!before) return { ...answer, parts: apart(classes), ...(area && { outside: beyond(area, classes.at(-1)!.parts) }) }
  const changed = await changedIn(before.classes, classes, census, area ?? undefined, pause)
  return { ...answer, parts: changed.map(({ parts }) => parts), changed: changed.map(({ parts: _, ...counts }) => counts), before: { ...before.answer, parts: [] } }
})
/** What else is asked of each part, from the share of every census area in it. */
type Also = (field: Awaited<ReturnType<typeof fieldOf>>, shares: ReadonlyMap<string, number>, residents: number | null) => Promise<{ groups: (number | null)[] }>
/** What changed between two sets of areas, and who is there. */
export async function changedIn(before: readonly Upto[], after: readonly Upto[], census: CensusAsked, within: Parts | undefined, pause: Tools['pause'], boxes?: readonly Box[], also?: Also): Promise<({ parts: Parts; groups?: (number | null)[] } & Counts)[]> {
  await pause()
  const partsOf = (some: readonly Upto[]) => some.map(({ parts }) => parts)
  const all = changedAreas(partsOf(before), partsOf(after))
  const field = await fieldOf(within ?? [before, after].flatMap((some) => some.at(-1)!.parts), census, pause, boxes)
  // By block, since what is drawn leaves out slivers where people may live.
  const insides = CHANGES.map((): Block[] => [])
  for (const block of field.blocks) {
    const [was, is] = [before, after].map((some) => some.findIndex(({ blocks }) => blocks.has(block.geoid))) as [number, number]
    if (was >= 0 || is >= 0) insides[was < 0 ? 0 : is < 0 ? 4 : is < was ? 1 : is > was ? 3 : 2]!.push(block)
  }
  const found: ({ parts: Parts; groups?: (number | null)[] } & Counts)[] = []
  for (const [at, parts] of all.entries()) {
    await pause()
    const inside = insides[at]!
    const shares = field.share(parts, inside, within)
    const residents = parts.length || inside.length ? field.residents(parts, inside, within, shares) : nobody()
    found.push({ parts, residents, jobs: inside.length ? await field.jobs(inside) : nobody(), ...await also?.(field, shares, residents.value) })
  }
  return found
}
/** Residents near each transit route and no other: what the census areas around it would lose without it. */
async function aloneIn(near: readonly { pieces: Parts }[], all: Parts, blocks: readonly Block[], field: Awaited<ReturnType<typeof fieldOf>>, within: Parts | undefined, pause: Tools['pause']): Promise<number[]> {
  const uses = new Map<Parts[number], number>()
  for (const { pieces } of near) for (const piece of pieces) uses.set(piece, (uses.get(piece) ?? 0) + 1)
  const shares = field.share(all, blocksInside(all, blocks), within)
  const found: number[] = []
  for (const { pieces } of near) {
    await pause()
    // Only around what no other has can anything be lost.
    const own = new Set(pieces.filter((piece) => uses.get(piece) === 1))
    const some = areasClose([...own], field.areas)
    const others = all.filter((piece) => !own.has(piece))
    const inOthers = blocksInside(others, blocksOf(some, blocks))
    // Working out the share of a census area without homes takes long, and adds nothing where nobody lives.
    const left = field.share(others, inOthers, within, some.filter(({ geoid }) => field.livedIn(geoid)))
    const today = sumOf(new Map(some.map(({ geoid }) => [geoid, Math.max(0, (shares.get(geoid) ?? 0) - (left.get(geoid) ?? 0))])), field.livedIn)
    const reached = new Set(inOthers)
    found.push(field.growth ? Math.max(0, today + growthOf(blocksInside([...own], blocks).filter((block) => !reached.has(block)), field.growth, 'residents')) : today)
  }
  return found
}
/** The blocks of some census areas. */
const blocksOf = (areas: readonly CensusArea[], blocks: readonly Block[]) => {
  const ids = new Set(areas.map(({ geoid }) => geoid))
  const lengths = [...new Set(areas.map(({ geoid }) => geoid.length))]
  return blocks.filter(({ geoid }) => lengths.some((length) => ids.has(geoid.slice(0, length))))
}

/** More than this is only downloaded when an analysis asks. */
const MOST_AHEAD = 40
/** Downloads what the analyses of an area will ask the Census Bureau and this site for, which the browser then keeps. A failure says nothing, since the analysis asks again. */
export async function fetchAhead({ boxes, census }: { boxes: Box[]; census: CensusAsked }, { pause }: Tools): Promise<void> {
  if (squaresForBoxes(boxes, 0.05).length > MOST_AHEAD) return
  const { level, year } = census
  try {
    await livingNear(boxes, census, pause)
    const ids = (await areasNear[level](boxes, pause)).map(({ geoid }) => geoid)
    const tracts = [...new Set(ids.map((geoid) => geoid.slice(0, 11)))]
    await Promise.all([surveyOf(ids, level, year, CELLS), surveyOf(tracts, 'tract', year, TRACT_CELLS), surveyOf(ids, level, year, shareCells(GROUPS))])
  } catch (error) {
    if (!(error instanceof CannotAnswer)) nullWhenRefused(error)
  }
}

/** Of more places, only the figures of each are kept and not its area, which would make the project file very large. */
const MOST_OWN = 100
interface ReachedArea { answer: Omit<Reach, 'times'>; counted: Reached[]; classes: Upto[] }
async function reachedFrom({ places: asked, to: isTo, stops, limits, transit, delays, ways, census }: ReachQuestion, pause: Tools['pause']): Promise<ReachedArea | null> {
  const inFeeds = await placesIn(stops, pause)
  const places = asked.flatMap(({ id, at }) => { const own = at ?? inFeeds.get(id); return own ? [{ id, at: own }] : [] })
  const around = (some: typeof places, miles: number): Around => ({ straight: [], paths: [], parts: [], walks: transit?.only ? [] : [{ places: some, miles, delays }] })
  const alone = places.length > 1 ? places : []
  const measured = await areasAround([...limits.map(({ miles }) => around(places, miles)), ...alone.flatMap((place) => limits.map(({ miles }) => around([place], miles)))], ways, pause)
  if (!measured) return null
  let idle: string[] = []
  if (transit) {
    const ridden = await riddenFrom(places.map(({ at }) => at), limits.map(({ minutes }) => minutes), transit, !!isTo, pause)
    idle = places.filter((_, i) => ridden[i]!.every((circles) => !circles.length)).map(({ id }) => id)
    ridden.forEach((own, i) => own.forEach((circles, at) => {
      for (const area of [measured.areas[at]!, ...(alone.length ? [measured.areas[limits.length * (i + 1) + at]!] : [])]) area.circles = [...area.circles, ...circles]
    }))
  }
  const joined: Parts[] = []
  for (const area of measured.areas) {
    await pause()
    joined.push(joinedOf([area]))
  }
  const field = await fieldOf(joined.flat(), census, pause)
  const count = async (parts: Parts, inside: readonly Block[]): Promise<Reached> => {
    await pause()
    // By transit alone, nothing may be in reach. That is known, unlike where the census has no figures.
    if (!parts.length) return { residents: nobody(), jobs: nobody(), sqMi: 0 }
    return { residents: field.residents(parts, inside), jobs: await field.jobs(inside), sqMi: areaSqMi(parts) }
  }
  const counted: Reached[] = []
  const insides = joined.map((parts) => blocksInside(parts, field.blocks))
  for (const [i, parts] of joined.entries()) counted.push(await count(parts, insides[i]!))
  const from = (i: number): Reach['each'][string] => {
    const [start, end] = [i * limits.length, (i + 1) * limits.length]
    if (!i || alone.length > MOST_OWN) return counted.slice(start, end)
    const own = apart(joined.slice(start, end).map((parts) => ({ parts })))
    return counted.slice(start, end).map((one, at) => ({ ...one, parts: own[at]! }))
  }
  const each: Reach['each'] = {}
  for (const [i, { id }] of places.entries()) {
    await pause()
    each[id] = from(alone.length ? i + 1 : 0)
  }
  return {
    answer: { ...walkedOf(measured), each, ...(idle.length && { idle }) },
    counted: counted.slice(0, limits.length), classes: limits.map((_, i) => ({ parts: joined[i]!, blocks: idsOf(insides[i]!) })),
  }
}
export const reach = comparing(reachedFrom, async ({ answer, counted, classes }, before, { limits, census }, pause): Promise<Reach> => {
  const timesOf = (some: readonly Reached[], parts?: readonly Parts[]) => limits.map(({ minutes }, i) => ({ minutes, parts: parts?.[i] ?? [], ...some[i]! }))
  if (!before) return { ...answer, times: timesOf(counted, apart(classes)) }
  return { ...answer, times: timesOf(counted), changed: await changedIn(before.classes, classes, census, undefined, pause), before: { ...before.answer, times: timesOf(before.counted) } }
})

/** What rides reach from each place in each number of minutes, or from where they reach it. */
async function riddenFrom(starts: readonly LngLat[], minutes: readonly number[], { drawn, feeds, day, from, to, mph, riding }: NonNullable<ReachQuestion['transit']>, isTo: boolean, pause: Tools['pause']): Promise<Circle[][][]> {
  const opened = await openParts(feeds, pause)
  const network = buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn, day })
  await pause()
  const around = Math.max(...minutes) * 60 + lookAhead(ridesOf(riding))
  const [first, last] = isTo ? [from * 60 - around, to * 60] : [from * 60, to * 60 + around]
  const kept = { ...network, trips: network.trips.filter(({ arr, dep }) => arr[arr.length - 1]! >= first && dep[0]! <= last) }
  // Whoever leaves backward at the end of the period arrives then. The first wait is how early they get there.
  const rides = { prepared: prepare(isTo ? reversed(kept, to * 60) : kept), stops: network.stops, transfers: walksBetween(network.stops, mph, riding.between), mph, riding, ...(isTo ? { from: 0, to: (to - from) * 60 } : { from: from * 60, to: to * 60 }) }
  const found: Circle[][][] = []
  for (const at of starts) found.push(await reachedByTransit(at, minutes, rides, pause))
  return found
}
