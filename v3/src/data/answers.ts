// Works out an analysis. Each question holds everything its answer depends on, so the same question always has the same answer.
// Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas, rounded, sharedBy, without } from '../engines/clip.ts'
import { blocksInside, cutAreas, sharesInside, type Block, type Counts, type Figure } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { CELLS, profileOf, shadesOf, TRACT_CELLS, type Profile } from '../engines/profile.ts'
import type { Delays } from '../engines/streets.ts'
import type { Around, Ways } from '../project/around.ts'
import type { AreaProfile, Coverage, Id, LngLat, Parts, Reach, Reached, Study } from '../project/types.ts'
import { areasNear, blocksNear, residentsOf, surveyOf } from './census.ts'
import { FetchError } from './fetchJson.ts'
import { jobsByArea } from './jobs.ts'
import { areasAround, boxOf, FAILED, jobsInside, nullWhenRefused, residentsIn, type Measured, type Tools } from './near.ts'

type Census = Study['census']
export interface ProfileQuestion { things: { id: Id; around: Around }[]; ways: Ways; census: Census }
export interface CoverageQuestion {
  /** What is near each at its frequent stops, and at the others. `every` is null when it does not run. */
  routes: { id: Id; every: number | null; frequent: Around; other: Around }[]
  /** What the percentages are of. */
  area: Parts | null
  ways: Ways
  census: Census
}
export interface ReachQuestion { places: { id: Id; at: LngLat }[]; limits: { minutes: number; miles: number }[]; delays: Delays; ways: Ways; census: Census }

/** `streets` or `failed`: something could not be downloaded. */
export type Unanswered = 'streets' | 'failed' | 'tooLarge'
export type Answer<Output> = { output: Output } | { problem: Unanswered }

/** Map squares of 0.05 degrees. A few hundred hold a large city and its suburbs. */
const MOST_SQUARES = 500
class TooLarge extends Error {}

/** Turns the reasons there can be no answer into one. */
const answering = <Question, Output>(work: (question: Question, pause: Tools['pause']) => Promise<Output | null>) =>
  async (question: Question, { pause }: Tools): Promise<Answer<Output>> => {
    try {
      const output = await work(question, pause)
      return output ? { output } : { problem: 'streets' }
    } catch (error) {
      if (error instanceof TooLarge) return { problem: 'tooLarge' }
      if (error instanceof FetchError) return { problem: 'failed' }
      throw error
    }
  }

const nobody = (...years: number[]): Figure => ({ value: 0, years, areas: 0 })

/** The census around some areas, and how to count in any part of it. */
async function fieldOf(parts: Parts, { level, year, partial }: Census, pause: Tools['pause']) {
  const boxes = parts.map(([outer]): Box => boxOf(outer!))
  if (squaresForBoxes(boxes, 0.05).length > MOST_SQUARES) throw new TooLarge()
  const [areas, blocks] = await Promise.all([areasNear[level](boxes, pause), blocksNear(boxes, pause)])
  await pause()
  const residents = await residentsOf(areas.map(({ geoid }) => geoid), level, year)
  const share = (pieces: Parts, inside: readonly Block[], within?: Parts) => sharesInside(pieces, areas, inside, partial, within)
  return {
    areas, blocks, share,
    residents: (pieces: Parts, inside: readonly Block[], within?: Parts): Figure => {
      const shares = share(pieces, inside, within)
      // Where there is a census but none of it is near, nobody is.
      return areas.length && !shares.size ? nobody(year) : residentsIn(shares, areas, residents, year)
    },
    jobs: (inside: readonly Block[]): Promise<Figure> => jobsInside(inside, blocks.length > 0).catch((error: unknown) => nullWhenRefused(error) ?? FAILED),
  }
}
const walkedOf = ({ streetsFrom, far }: Measured) => ({ streetsFrom, far })

export const areaProfile = answering(async ({ things, ways, census }: ProfileQuestion, pause): Promise<AreaProfile | null> => {
  const measured = await areasAround(things.map(({ around }) => around), ways, pause)
  if (!measured) return null
  const all = measured.areas.flat()
  const field = await fieldOf(all, census, pause)
  const cut = cutAreas(all, field.areas)
  await pause()
  const near = [...new Set([...cut.map(({ area }) => area.geoid), ...field.share(all, blocksInside(all, field.blocks)).keys()])]
  const surveys = {
    areas: await surveyOf(near, census.level, census.year, CELLS),
    tracts: await surveyOf([...new Set(near.map((geoid) => geoid.slice(0, 11)))], 'tract', census.year, TRACT_CELLS),
  }
  const look = async (pieces: Parts): Promise<{ profile: Profile; counts: Counts }> => {
    await pause()
    const inside = blocksInside(pieces, field.blocks)
    const jobs = await field.jobs(inside)
    return {
      profile: tidy(profileOf(field.share(pieces, inside), surveys, jobs.value, areaSqMi(joinAreas(pieces)))),
      counts: { residents: field.residents(pieces, inside), jobs },
    }
  }
  const { profile: total, counts } = await look(all)
  const each: AreaProfile['each'] = {}
  for (const [i, { id }] of things.entries()) each[id] = things.length === 1 ? total : (await look(measured.areas[i]!)).profile
  const jobs = await jobsByArea(cut.map(({ area }) => area.geoid)).catch(nullWhenRefused)
  await pause()
  return {
    ...walkedOf(measured), total, each, counts,
    areas: cut.map(({ area, parts }) => ({ geoid: area.geoid, parts: rounded(parts), values: tidyShades(shadesOf(area.geoid, surveys, jobs?.get(area.geoid), areaSqMi(area.parts))) })),
  }
})
/** Saved with the project, so without digits that mean nothing. */
const tidyNumber = (value: number) => Number(value.toPrecision(9))
const tidy = (profile: Profile): Profile => Object.fromEntries(Object.entries(profile).map(([id, { value, margin }]) => [id, { value: value === null ? null : tidyNumber(value), ...(margin !== undefined && { margin: tidyNumber(margin) }) }]))
const tidyShades = (shades: Record<string, number | null>) => Object.fromEntries(Object.entries(shades).map(([id, value]) => [id, value === null ? null : Number(value.toPrecision(5))]))

export const coverage = answering(async ({ routes, area, ways, census }: CoverageQuestion, pause): Promise<Coverage | null> => {
  const measured = await areasAround(routes.flatMap(({ frequent, other }) => [frequent, other]), ways, pause)
  if (!measured) return null
  const near = routes.map(({ id, every }, i) => ({ id, every, frequent: measured.areas[i * 2]!, all: [...measured.areas[i * 2]!, ...measured.areas[i * 2 + 1]!] }))
  const within = area ?? undefined
  const field = await fieldOf(area ?? near.flatMap(({ all }) => all), census, pause)
  const blocks = area ? blocksInside(area, field.blocks) : [...field.blocks]
  const count = async (pieces: Parts, inside: readonly Block[]): Promise<Counts> => {
    await pause()
    return pieces.length ? { residents: field.residents(pieces, inside, within), jobs: await field.jobs(inside) } : { residents: nobody(), jobs: nobody() }
  }
  const found = near.map((route) => ({ ...route, inside: new Set(blocksInside(route.all, blocks)), insideFrequent: new Set(blocksInside(route.frequent, blocks)) }))
  type Found = (typeof found)[number]
  const nearAny = (some: readonly Found[]) => count(some.flatMap(({ all }) => all), blocks.filter((block) => some.some(({ inside }) => inside.has(block))))
  const nearAll = await nearAny(found)
  const answers: Coverage['routes'] = {}
  for (const route of found) {
    const others = found.length > 1 ? (await nearAny(found.filter((one) => one !== route))).residents.value : 0
    const { value } = nearAll.residents
    answers[route.id] = { every: route.every, ...await count(route.all, [...route.inside]), alone: value === null || others === null ? null : Math.max(0, value - others) }
  }
  await pause()
  const cut = (pieces: Parts) => (area ? sharedBy(joinAreas(pieces), area) : joinAreas(pieces))
  const frequent = cut(near.flatMap((route) => route.frequent))
  await pause()
  const everywhere = cut(near.flatMap(({ all }) => all))
  return {
    ...walkedOf(measured),
    frequent: rounded(frequent), other: rounded(without(everywhere, frequent)),
    whole: area && await count(area, blocks),
    nearFrequent: await count(near.flatMap((route) => route.frequent), blocks.filter((block) => found.some(({ insideFrequent }) => insideFrequent.has(block)))),
    near: nearAll,
    routes: answers,
  }
})
export const reach = answering(async ({ places, limits, delays, ways, census }: ReachQuestion, pause): Promise<Reach | null> => {
  const around = (some: typeof places, miles: number): Around => ({ straight: [], paths: [], parts: [], walks: [{ places: some, miles, delays }] })
  const alone = places.length > 1 ? places : []
  const measured = await areasAround([...limits.map(({ miles }) => around(places, miles)), ...alone.flatMap((place) => limits.map(({ miles }) => around([place], miles)))], ways, pause)
  if (!measured) return null
  const joined: Parts[] = []
  for (const pieces of measured.areas) {
    await pause()
    joined.push(joinAreas(pieces))
  }
  const field = await fieldOf(joined.flat(), census, pause)
  const count = async (parts: Parts): Promise<Reached> => {
    await pause()
    const inside = blocksInside(parts, field.blocks)
    return { residents: field.residents(parts, inside), jobs: await field.jobs(inside), sqMi: areaSqMi(parts) }
  }
  const counted: Reached[] = []
  for (const parts of joined) counted.push(await count(parts))
  const from = (i: number) => counted.slice(i * limits.length, (i + 1) * limits.length)
  return {
    ...walkedOf(measured),
    times: limits.map(({ minutes }, i) => ({ minutes, parts: rounded(without(joined[i]!, joined[i - 1] ?? [])), ...counted[i]! })),
    each: Object.fromEntries(places.map(({ id }, i) => [id, from(alone.length ? i + 1 : 0)])),
  }
})
