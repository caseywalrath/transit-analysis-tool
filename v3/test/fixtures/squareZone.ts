// A zone nobody has drawn: a square of some square miles with a hub in the middle and six places that many trips go to.
import { drawRequests, longestWaitOf, randomFrom, USUAL_RULES, type DispatchRules, type Place, type Request } from '../../src/engines/dispatch.ts'

export function square(sqMi: number, trips: number, seed: number, from = 360, to = 1260): Request[] {
  const [random, side] = [randomFrom(seed), Math.sqrt(sqMi)]
  const centers = Array.from({ length: 6 }, (): Place => [random() * side, random() * side])
  const place = (): Place => {
    if (random() < 0.15) return [side / 2, side / 2]
    if (random() >= 0.4) return [random() * side, random() * side]
    const [x, y] = centers[Math.floor(random() * 6)]!
    return [x + (random() - 0.5) * side * 0.2, y + (random() - 0.5) * side * 0.2]
  }
  return drawRequests(trips, from, to, random, () => [place(), place()])
}
export const threeDays = (sqMi: number, trips: number, from?: number, to?: number): Request[][] => [1, 2, 3].map((seed) => square(sqMi, trips, seed, from, to))
export function rulesFor(sqMi: number, averageWait = 15): DispatchRules {
  const side = Math.sqrt(sqMi)
  return { ...USUAL_RULES, averageWait, longestWait: longestWaitOf(averageWait), starts: Array.from({ length: 9 }, (_, i): Place => [(side * ((i % 3) + 0.5)) / 3, (side * (Math.floor(i / 3) + 0.5)) / 3]) }
}
