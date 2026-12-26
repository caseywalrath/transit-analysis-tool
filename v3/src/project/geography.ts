// Reporting units are independent of the boundary of a study and the source of its counts.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas } from '../engines/clip.ts'
import { HEXAGON_ACRES, ringOf } from '../engines/hexagons.ts'
import { aroundOf, waysOf, type Around, type Ways } from './around.ts'
import type { Demand, Id, NearRule, Overlap, Parts, Project, Result, Study, Times } from './types.ts'

export const CELL_SIZES = [96, HEXAGON_ACRES, 320]
interface Grid { kind: 'hex'; acres: number }
interface Census { kind: 'census'; level: Study['census']['level'] }
export type Geography = Grid | Census | { kind: 'custom'; ids: Id[] } | { kind: 'walk'; ids: Id[]; rule: NearRule }
export type GeographyAsked = Grid | Census | { kind: 'custom'; polygons: { name: string; parts: Parts }[] } | { kind: 'walk'; origins: { name: string; around: Around }[]; ways: Ways }
export type Zone = NonNullable<Demand['areas']>[number]

/** Only the relevant features and walking settings belong in the question's hash. */
export function geographyOf(project: Project, geography?: Geography): GeographyAsked | null {
  if (!geography || geography.kind === 'hex' || geography.kind === 'census') return geography ?? null
  const features = geography.ids.map((id) => project.features[id])
  if (geography.kind === 'custom') {
    const polygons = features.flatMap((one) => one?.type === 'polygon' ? [{ name: one.name, parts: one.parts }] : [])
    return polygons.length ? { kind: 'custom', polygons } : null
  }
  const origins = features.flatMap((one) => one?.type === 'point' ? [{ name: one.name, around: aroundOf(project, [one.id], () => geography.rule) }] : [])
  return origins.length ? { kind: 'walk', origins, ways: waysOf(project, origins.map(({ around }) => around)) } : null
}

/** Hexagons in a study area from which a map takes noticeably long to work out and to draw. */
const MANY = 10_000
/** How many hexagons a map would divide its study area into when they are very many, and the smallest size that makes them fewer. */
export function manyHexagons(project: Project, result: Result): { count: number; lighter: number | null } | null {
  if (result.kind !== 'demand' && result.kind !== 'times') return null
  const { areaId, geography } = result.inputs
  const area = areaId ? project.features[areaId] : undefined
  if (area?.type !== 'polygon' || (geography && geography.kind !== 'hex')) return null
  const acres = areaSqMi(area.parts) * 640
  const size = geography?.acres ?? HEXAGON_ACRES
  return acres / size > MANY ? { count: Math.round(acres / size), lighter: CELL_SIZES.find((one) => one > size && acres / one <= MANY) ?? null } : null
}

export const zoneOf = (output: Demand | Times, id: number) => output.areas?.[id] ?? output.before?.areas?.[id]
const cutOf = (output: Demand | Times, id: number) => output.cuts?.[id] ?? output.before?.cuts?.[id]
const isGrid = (output: Demand | Times) => !output.areas && !output.before?.areas
const cellOf = (output: Demand | Times) => output.cellAcres ?? output.before?.cellAcres ?? HEXAGON_ACRES
export function partsOfZone(output: Demand | Times, id: number): Parts {
  const zone = zoneOf(output, id) ?? cutOf(output, id)
  if (zone) return zone.parts
  if (!isGrid(output)) return []
  const grid = output.hexagons.length ? output.grid : output.before?.grid ?? output.grid
  return [[ringOf(grid, id, output.cellAcres ?? output.before?.cellAcres)]]
}
export function attributesOfZone(output: Demand | Times, id: number) {
  const zone = zoneOf(output, id)
  if (zone) return { area: zone.name, acres: zone.acres }
  const cut = cutOf(output, id)
  return cut || output.cellAcres ? { acres: cut?.acres ?? output.cellAcres } : {}
}

/** The land of only the areas in these rows, each piece once, including areas in just the baseline. */
export function mappedAcres(output: Demand | Times, rows: readonly { id: number }[]): number {
  if (isGrid(output)) return rows.reduce((sum, { id }) => sum + (cutOf(output, id)?.acres ?? cellOf(output)), 0)
  const ids = new Set(rows.map(({ id }) => id))
  if (overlapsIn(output).some((one) => one.ids.filter((id) => ids.has(id)).length > 1)) return areaSqMi(joinAreas(rows.flatMap(({ id }) => zoneOf(output, id)?.parts ?? []))) * 640
  return rows.reduce((sum, row) => sum + (zoneOf(output, row.id)?.acres ?? 0), 0)
}
const overlapsIn = (output: Demand | Times): readonly Overlap<object>[] => [...output.overlaps ?? [], ...output.before?.overlaps ?? []]
/** Whether people are in more than one of its areas, so that the areas come to more than their total. */
export const hasOverlaps = (output: Demand | Times): boolean => overlapsIn(output).length > 0
/** What some areas come to together. Whoever is in several of them counts once. */
export function togetherIn<One extends { id: number }, Figures>(rows: readonly One[], overlaps: readonly Overlap<Figures>[] | undefined, of: (one: One | Figures) => number): number {
  const ids = new Set(rows.map(({ id }) => id))
  const twice = (overlaps ?? []).reduce((sum, one) => sum + Math.max(0, one.ids.filter((id) => ids.has(id)).length - 1) * of(one.figures), 0)
  return Math.max(0, rows.reduce((sum, one) => sum + of(one), 0) - twice)
}

/** Best to worst. A resident outside the time limit stays in the denominator. Whoever is in several areas counts in the first of them. */
export function accessDistribution(rows: Times['hexagons'], jobs: boolean, overlaps: Times['overlaps'] = []) {
  const left = new Map(rows.map(({ id, residents }) => [id, residents]))
  for (const { ids, figures } of overlaps) for (const id of ids.filter((one) => left.has(one)).slice(1)) left.set(id, Math.max(0, left.get(id)! - figures.residents))
  const populated = rows.map((row) => ({ ...row, residents: left.get(row.id)! })).filter(row => row.residents > 0)
  const residents = populated.reduce((sum, row) => sum + row.residents, 0)
  const ranked = populated.filter(row => row.value !== null)
    .sort((a, b) => jobs ? b.value! - a.value! : a.value! - b.value!)
  const threshold = (share: number) => {
    let remaining = residents * share
    return ranked.find(row => (remaining -= row.residents) <= 0)?.value ?? null
  }
  return { residents, bestTenth: threshold(0.1), median: threshold(0.5), nineTenths: threshold(0.9) }
}
