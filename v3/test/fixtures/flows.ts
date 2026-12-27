// Makes the commute file of a state from a list of commutes, in the layout that tools/flows.mjs writes and src/data/flows.ts reads.
import { gzipSync } from 'node:zlib'

/** A tract and a place in it, as "08031000100 0820000". */
type Unit = string
export interface MadeFlows {
  state: string
  year: number
  /** By id. */
  places: Record<string, string>
  pairs: readonly [work: Unit, home: Unit, all: number, low: number][]
  /** The place of each block, for tracts in several. */
  split?: Record<string, readonly [block: string, place: string][]>
}

function varints(values: readonly number[]): number[] {
  return values.flatMap((value) => {
    const bytes: number[] = []
    for (; value > 127; value >>>= 7) bytes.push((value & 127) | 128)
    return [...bytes, value]
  })
}

export function flowsFile({ state, year, places: names, pairs, split = {} }: MadeFlows): Buffer {
  const units = [...new Set([...pairs.flatMap(([work, home]) => [work, home]), ...Object.entries(split).flatMap(([tract, blocks]) => blocks.map(([, place]) => `${tract} ${place}`))])].sort()
  const parts = units.map((unit) => unit.split(' ') as [tract: string, place: string])
  const [tracts, places] = [[...new Set(parts.map(([tract]) => tract))], Object.keys(names).sort()]
  const sorted = pairs.map(([work, home, all, low]) => ({ work: units.indexOf(work), home: units.indexOf(home), all, low })).sort((a, b) => a.work - b.work || a.home - b.home)
  const cut = Object.entries(split).sort(([a], [b]) => (a < b ? -1 : 1))
  const steps = (values: readonly number[], startsAgain: (at: number) => boolean) => values.map((value, i) => value - (i === 0 || startsAgain(i) ? 0 : values[i - 1]!))
  const blocks = cut.flatMap(([tract, own]) => own.map(([block, place]) => ({ tract, block: Number(block), unit: parts.filter(([one]) => one === tract).findIndex(([, one]) => one === place) })))
  const head = {
    version: 1, state, year, tracts, unitsIn: tracts.map((tract) => parts.filter(([one]) => one === tract).length), placeOf: parts.map(([, place]) => places.indexOf(place)),
    places: places.map((id) => [id, names[id]]), pairs: sorted.length, split: cut.map(([tract, own]) => [tract, own.length]),
  }
  const columns = [
    units.map((_, unit) => sorted.filter(({ work }) => work === unit).length), steps(sorted.map(({ home }) => home), (i) => sorted[i]!.work !== sorted[i - 1]!.work), sorted.map(({ all }) => all), sorted.map(({ low }) => low),
    steps(blocks.map(({ block }) => block), (i) => blocks[i]!.tract !== blocks[i - 1]!.tract), blocks.map(({ unit }) => unit),
  ]
  return gzipSync(Buffer.concat([Buffer.from(`${JSON.stringify(head)}\n`), ...columns.map((column) => Buffer.from(varints(column)))]))
}
