// Reporting units are independent of the boundary of a study and the source of its counts.
import { HEXAGON_ACRES, ringOf } from '../engines/hexagons.ts'
import { aroundOf, waysOf, type Around, type Ways } from './around.ts'
import type { Demand, Id, NearRule, Parts, Project, Study, Times } from './types.ts'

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

export const zoneOf = (output: Demand | Times, id: number) => output.areas?.[id] ?? output.before?.areas?.[id]
export function partsOfZone(output: Demand | Times, id: number): Parts {
  const zone = zoneOf(output, id)
  if (zone) return zone.parts
  if (output.areas || output.before?.areas) return []
  const grid = output.hexagons.length ? output.grid : output.before?.grid ?? output.grid
  return [[ringOf(grid, id, output.cellAcres ?? output.before?.cellAcres)]]
}
export function attributesOfZone(output: Demand | Times, id: number) {
  const zone = zoneOf(output, id)
  return zone ? { area: zone.name, acres: zone.acres } : output.cellAcres ? { acres: output.cellAcres } : {}
}

/** Sum only the reporting cells represented by these rows, including cells in just the baseline. */
export function mappedAcres(output: Demand | Times, rows: readonly { id: number }[]): number {
  if (!output.areas && !output.before?.areas) return rows.length * (output.cellAcres ?? output.before?.cellAcres ?? HEXAGON_ACRES)
  return rows.reduce((sum, row) => sum + (zoneOf(output, row.id)?.acres ?? 0), 0)
}

/** Best to worst. A resident outside the time limit stays in the denominator. */
export function accessDistribution(rows: Times['hexagons'], jobs: boolean) {
  const populated = rows.filter(row => row.residents > 0)
  const residents = populated.reduce((sum, row) => sum + row.residents, 0)
  const ranked = populated.filter(row => row.value !== null)
    .sort((a, b) => jobs ? b.value! - a.value! : a.value! - b.value!)
  const threshold = (share: number) => {
    let remaining = residents * share
    return ranked.find(row => (remaining -= row.residents) <= 0)?.value ?? null
  }
  return { residents, bestTenth: threshold(0.1), median: threshold(0.5), nineTenths: threshold(0.9) }
}
