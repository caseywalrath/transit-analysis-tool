// The schedules of a transit route as one timeline: what its patterns run together, averaged over its directions.
// An edit of that timeline goes back to every pattern in proportion, so each keeps its part of the trips.
import { tripsOn, type Band } from './schedule.ts'

/** Two directions that change frequency, start or end this close together, in minutes, do so at the same time. */
const CLOSE = 30
/** Averages of times are to five minutes, as timetables are. */
const TO = 5
/** A direction counts in a period when it runs in at least this share of it. */
const MOST = 0.5
/** A few minutes that differ by less than this share are no period of their own. */
const ALIKE = 0.1

const overlap = (a: Pick<Band, 'from' | 'to'>, b: Pick<Band, 'from' | 'to'>) => Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from))
const lengthOf = ({ from, to }: Pick<Band, 'from' | 'to'>) => to - from
const minutesIn = (bands: readonly Band[], period: Pick<Band, 'from' | 'to'>) => bands.reduce((sum, band) => sum + overlap(band, period), 0)
const tripsWithin = (bands: readonly Band[], period: Pick<Band, 'from' | 'to'>) => bands.reduce((sum, band) => sum + overlap(band, period) / band.everyMin, 0)
const isSame = (a: readonly Band[], b: readonly Band[]) => a.length === b.length && a.every(({ from, to, everyMin }, i) => from === b[i]!.from && to === b[i]!.to && everyMin === b[i]!.everyMin)

/** To whole minutes, as every frequency is shown. */
export const wholeMinutes = (bands: readonly Band[]): Band[] => bands.map((band) => ({ ...band, everyMin: Math.max(1, Math.round(band.everyMin)) }))

/** Several patterns whose periods are the same ones, or lie apart, as one. Null when they are not. */
export function stacked(patterns: readonly (readonly Band[])[]): Band[] | null {
  const found = new Map<string, Band>()
  for (const band of patterns.flat()) {
    const [key, { from, to, everyMin }] = [`${band.from}-${band.to}`, band]
    const known = found.get(key)
    found.set(key, known ? { from, to, everyMin: 1 / (1 / known.everyMin + 1 / everyMin) } : band)
  }
  const bands = [...found.values()].sort((a, b) => a.from - b.from)
  return bands.every((band, i) => !i || band.from >= bands[i - 1]!.to) ? bands : null
}

/** Neighbors that would read the same are one period, and so is a sliver with the one beside it that is about as frequent, unless someone split it there. */
function joined(bands: readonly Band[], isSplit: (at: number) => boolean = () => true): Band[] {
  const all: Band[] = []
  for (const band of bands) {
    const last = all.at(-1)
    const isShort = !!last && Math.min(lengthOf(last), lengthOf(band)) < CLOSE
    const alike = last?.to === band.from && (Math.round(last.everyMin) === Math.round(band.everyMin) || (isShort && Math.abs(last.everyMin - band.everyMin) <= ALIKE * band.everyMin))
    if (!last || !alike || (Math.abs(last.everyMin - band.everyMin) < 1e-6 && isSplit(band.from))) all.push({ ...band })
    else {
      const trips = lengthOf(last) / last.everyMin + lengthOf(band) / band.everyMin
      all[all.length - 1] = { from: last.from, to: band.to, everyMin: (band.to - last.from) / trips }
    }
  }
  return all
}

interface Edge { at: number; way: number; opens: boolean; closes: boolean }
const edgesOf = (bands: readonly Band[], way: number): Edge[] => bands.flatMap((band, i) => [
  { at: band.from, way, opens: true, closes: bands[i - 1]?.to === band.from },
  ...(bands[i + 1]?.from === band.to ? [] : [{ at: band.to, way, opens: false, closes: true }]),
])
/** Where periods meet. Those of two directions that are close are one place, halfway between them. */
function placesOf(ways: readonly (readonly Band[])[]) {
  const places: Edge[][] = []
  for (const edge of ways.flatMap(edgesOf).sort((a, b) => a.at - b.at)) {
    const last = places.at(-1)
    const fits = last && edge.at - last[0]!.at <= CLOSE && last.every(({ way, opens, closes }) => way !== edge.way && ((opens && edge.opens) || (closes && edge.closes)))
    if (fits) last.push(edge)
    else places.push([edge])
  }
  return places.map((edges) => {
    const [first, last] = [edges[0]!.at, edges.at(-1)!.at]
    return { at: first === last ? first : Math.round((first + last) / 2 / TO) * TO, first, last, changes: edges.filter(({ opens, closes }) => opens && closes).length }
  })
}
/** A few minutes of trips one way while the other way runs all along say nothing about the period. */
const withoutStrays = (ways: readonly (readonly Band[])[]) =>
  ways.map((bands, i) => bands.filter((band) => lengthOf(band) >= CLOSE || !ways.some((other, j) => j !== i && other.some((long) => lengthOf(long) >= CLOSE && overlap(long, band) >= MOST * lengthOf(band)))))

/** One timeline for all directions. Where both run, their trips per hour are averaged; where only one does, it is that one's. */
export function averaged(all: readonly (readonly Band[])[]): Band[] {
  const ways = withoutStrays(all.filter((bands) => tripsOn(bands) > 0))
  if (ways.length < 2 || ways.every((bands) => isSame(bands, ways[0]!))) return joined(ways[0] ?? [])
  const places = placesOf(ways)
  const bands: Band[] = []
  const splits = new Set<number>()
  let before = 0
  for (const [i, start] of places.slice(0, -1).entries()) {
    const end = places[i + 1]!
    const period = { from: start.at, to: end.at }
    const running = lengthOf(period) > 0 ? ways.filter((way) => minutesIn(way, period) >= MOST * lengthOf(period)) : []
    if (running.length) {
      const perMinute = running.reduce((sum, way) => sum + tripsWithin(way, period) / minutesIn(way, period), 0) / running.length
      if (before === running.length && start.changes === running.length) splits.add(start.at)
      // Nothing is cut off where service begins and ends.
      bands.push({ from: before ? start.at : Math.max(start.first, bands.at(-1)?.to ?? 0), to: end.at, everyMin: 1 / perMinute })
    } else if (before) bands.at(-1)!.to = Math.min(start.last, end.at)
    before = running.length
  }
  if (before) bands.at(-1)!.to = places.at(-1)!.last
  return joined(bands, (at) => splits.has(at))
}

/**
 * The bands of every pattern, by direction, once a timeline that read `before` reads `after`. All that ran in a period
 * takes the period's new times, and its trips change by the same share. A new period is the main pattern's, each way.
 */
export function spread(ways: readonly (readonly (readonly Band[])[])[], before: readonly Band[], after: readonly Band[]): Band[][][] {
  if (ways.every((patterns) => patterns.length < 2 && patterns.every((bands) => isSame(bands, before)))) return ways.map((patterns) => patterns.map(() => after.map((band) => ({ ...band }))))
  const next = ways.map((patterns) => patterns.map((): Band[] => []))
  for (const band of after) {
    const was = before.reduce<Band | null>((best, one) => (overlap(one, band) > (best ? overlap(best, band) : 0) ? one : best), null)
    if (!was) {
      for (const patterns of next) patterns[0]?.push({ ...band })
      continue
    }
    const rates = ways.map((patterns) => {
      const minutes = minutesIn(patterns.length > 1 ? unionOf(patterns) : patterns.flat(), was)
      return minutes >= MOST * lengthOf(was) ? patterns.map((bands) => tripsWithin(bands, was) / minutes) : null
    })
    const running = rates.filter((one) => one !== null)
    const mean = running.flat().reduce((sum, rate) => sum + rate, 0) / Math.max(1, running.length)
    ways.forEach((patterns, way) => patterns.forEach((bands, i) => {
      const own = rates[way]
      if (!own) next[way]![i]!.push(...bands.flatMap((one) => (overlap(one, band) > 0 ? [{ ...one, from: Math.max(one.from, band.from), to: Math.min(one.to, band.to) }] : [])))
      else if (own[i]! > 0) next[way]![i]!.push({ from: band.from, to: band.to, everyMin: Math.round((1000 * band.everyMin * mean) / own[i]!) / 1000 })
    }))
  }
  return next
}
/** When any of them runs. */
function unionOf(patterns: readonly (readonly Band[])[]): Band[] {
  const all: Band[] = []
  for (const band of patterns.flat().sort((a, b) => a.from - b.from)) {
    const last = all.at(-1)
    if (last && band.from <= last.to) last.to = Math.max(last.to, band.to)
    else all.push({ ...band })
  }
  return all
}
