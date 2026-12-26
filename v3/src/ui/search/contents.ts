// What is inside the feeds and layers of a project: stops, and the values in tables. Only of files that are open already.
import type { FeatureCollection } from 'geojson'
import { matches } from '../../engines/gpkgFilter.ts'
import { openedFeed, type OpenedFeed } from '../../feeds.ts'
import { knownData } from '../../layerData.ts'
import { isShapes, stopKey, type FeedLayer, type ShapesLayer } from '../../project/routes.ts'
import type { Id, Project } from '../../project/types.ts'
import { createStore } from '../../view.ts'

/** More than this would only be scrolled past, and drawing them all would hold up typing. */
const MOST = 100
/** The best of all that was found, and how many there are. */
export interface Best<T> { some: T[]; total: number }
/** Puts the exact ones first, then those that start with the text. Within each, they keep their order. */
function bestOf<T>() {
  const ranks: [T[], T[], T[]] = [[], [], []]
  let total = 0
  return {
    add(rank: 0 | 1 | 2, one: () => T) { total++; if (ranks[rank].length < MOST) ranks[rank].push(one()) },
    get: (): Best<T> => ({ some: ranks.flat().slice(0, MOST), total }),
  }
}
const rankOf = (own: string, wanted: string): 0 | 1 | 2 | null => { const at = own.indexOf(wanted); return at < 0 ? null : at > 0 ? 2 : own.length === wanted.length ? 0 : 1 }
/** One letter is in nearly everything. */
const FEWEST = 2

export interface FoundStop { key: string; name: string; code: string; layer: FeedLayer; shape: number }
const lowerNames = new WeakMap<OpenedFeed, string[]>()
/** The stops of open feeds whose name contains the text or whose code starts with it. */
export function searchStops(layers: readonly FeedLayer[], text: string): Best<FoundStop> {
  const wanted = text.trim().toLowerCase()
  const best = bestOf<FoundStop>()
  if (wanted.length < FEWEST) return best.get()
  for (const layer of layers) {
    const feed = openedFeed(layer)
    if (!feed) continue
    let names = lowerNames.get(feed)
    if (!names) lowerNames.set(feed, names = feed.stops.map(({ name }) => name.toLowerCase()))
    feed.stops.forEach(({ id, name, code }, i) => {
      const [byName, byCode] = [rankOf(names[i]!, wanted), rankOf(code.toLowerCase(), wanted)]
      const rank = byCode === 0 ? 0 : byName ?? (byCode === 1 ? 1 : null)
      if (rank !== null) best.add(rank, () => ({ key: stopKey(layer.id, id), name, code, layer, shape: feed.routes.length + i }))
    })
  }
  return best.get()
}

/** The different texts of one column, in the order they come. */
interface Texts { column: string; values: string[]; lower: string[]; counts: number[] }
interface Prepared { /** The filter that it was read under. */ filter: string; texts: Texts[]; numbers: string[] }
/** By the shapes themselves, so that it goes when they are let go of. */
const prepared = new WeakMap<FeatureCollection, Map<Id, Prepared>>()
/** Changes when another layer can be searched. */
export const ready = createStore({ count: 0 })

const filterOf = ({ filter }: ShapesLayer) => JSON.stringify(filter ?? null)
const preparedOf = (layer: ShapesLayer): { data: FeatureCollection; own: Prepared } | null => {
  const data = knownData(layer)
  const own = data && prepared.get(data)?.get(layer.id)
  return data && own?.filter === filterOf(layer) ? { data, own } : null
}
/** At most so long at a time, so that the page can still answer. */
const SLICE_MS = 8
async function prepare(layer: ShapesLayer, data: FeatureCollection, isWanted: () => boolean): Promise<boolean> {
  const columns = new Map<string, Map<string, number>>()
  const numbers = new Set<string>()
  // The list has the names of those from OpenStreetMap already.
  const isListed = (column: string) => !!layer.source.from && column === 'name'
  let start = performance.now()
  const pause = async () => {
    if (performance.now() - start < SLICE_MS) return
    await new Promise((resolve) => setTimeout(resolve))
    start = performance.now()
  }
  for (const [i, { properties }] of data.features.entries()) {
    if (i % 32 === 0) { await pause(); if (!isWanted()) return false }
    if (!properties || !matches(properties, layer.filter)) continue
    for (const column of Object.keys(properties)) {
      const value: unknown = properties[column]
      if (typeof value === 'number') numbers.add(column)
      const text = typeof value === 'string' ? value.trim() : ''
      if (!text || isListed(column)) continue
      let own = columns.get(column)
      if (!own) columns.set(column, own = new Map())
      own.set(text, (own.get(text) ?? 0) + 1)
    }
  }
  const { nameColumn } = layer.source
  const texts: Texts[] = []
  for (const [column, all] of columns) {
    const one: Texts = { column, values: [], lower: [], counts: [] }
    for (const [value, count] of all) {
      if (one.values.length % 512 === 0) { await pause(); if (!isWanted()) return false }
      one.values.push(value); one.lower.push(value.toLowerCase()); one.counts.push(count)
    }
    if (column === nameColumn) texts.unshift(one)
    else texts.push(one)
  }
  const byLayer = prepared.get(data) ?? new Map<Id, Prepared>()
  byLayer.set(layer.id, { filter: filterOf(layer), texts, numbers: [...numbers] })
  prepared.set(data, byLayer)
  return true
}
let turn = 0
/** Reads the texts of every open layer once, in pauses. The latest call takes over from the one before. */
export async function prepareLayers(project: Pick<Project, 'layers'>): Promise<void> {
  const own = ++turn
  for (const layer of Object.values(project.layers)) {
    if (!isShapes(layer) || preparedOf(layer)) continue
    const data = knownData(layer)
    if (data && await prepare(layer, data, () => own === turn)) ready.set({ count: ready.get().count + 1 })
    if (own !== turn) return
  }
}

export interface FoundValue { layer: ShapesLayer; column: string; value: string | number; /** How many shapes have it. */ count: number }
/** Texts that contain what was typed, and numbers that are equal to it. */
export function searchValues({ layers, order }: Pick<Project, 'layers' | 'order'>, text: string): Best<FoundValue> {
  const wanted = text.trim().toLowerCase()
  const best = bestOf<FoundValue>()
  if (wanted.length < FEWEST) return best.get()
  const plain = wanted.replaceAll(',', '')
  const number = /^-?\d*\.?\d+$/.test(plain) ? Number(plain) : null
  for (const id of order) {
    const layer = layers[id]
    const found = isShapes(layer) ? preparedOf(layer) : null
    if (!isShapes(layer) || !found) continue
    if (number !== null) for (const column of found.own.numbers) {
      let count = 0
      for (const { properties } of found.data.features) if (properties?.[column] === number && matches(properties, layer.filter)) count++
      if (count) best.add(0, () => ({ layer, column, value: number, count }))
    }
    for (const { column, values, lower, counts } of found.own.texts) {
      for (let i = 0; i < lower.length; i++) {
        const rank = rankOf(lower[i]!, wanted)
        if (rank !== null) best.add(rank, () => ({ layer, column, value: values[i]!, count: counts[i]! }))
      }
    }
  }
  return best.get()
}
/** The places in its layer of the shapes that have a value. */
export const shapesWith = ({ layer, column, value }: Omit<FoundValue, 'count'>): number[] => (knownData(layer)?.features ?? []).flatMap(({ properties }, i) => {
  const own: unknown = properties?.[column]
  return (typeof own === 'string' ? own.trim() : own) === value && matches(properties, layer.filter) ? [i] : []
})
