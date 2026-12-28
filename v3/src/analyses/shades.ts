// What a demand map can be colored by. Every one is per acre, with the same classes on every map, so that two maps can be compared.
import { demandOf, SUPPORTED, supportedBy } from '../engines/demand.ts'
import { HEXAGON_ACRES } from '../engines/hexagons.ts'
import type { HexagonFigures, PeopleFigures } from '../project/types.ts'

export interface Shade {
  id: string
  label: string
  /** Of what the classes are, on the map's legend. */
  unit: string
  labels: string[]
  classOf: (hexagon: HexagonFigures) => number
  /** How many there are. None for the frequency. */
  of?: (hexagon: PeopleFigures) => number
}
const labelsOf = (edges: readonly number[]) => [`Under ${edges[0]}`, ...edges.slice(1).map((edge, i) => `${edges[i]}–${edge}`), `${edges.at(-1)} and over`]
/** How many there are to an acre of all of it, though the boundary may cut some off. */
export const densityOf = (hexagon: HexagonFigures, of: (figures: PeopleFigures) => number): number => of(hexagon.whole ?? hexagon) / (hexagon.whole?.acres ?? hexagon.acres ?? HEXAGON_ACRES)
const perAcre = (id: string, label: string, of: (hexagon: PeopleFigures) => number, edges: readonly number[]): Shade => ({
  id, label, of, unit: `${label} per acre`, labels: labelsOf(edges), classOf: (hexagon) => edges.filter((edge) => densityOf(hexagon, of) >= edge).length,
})
const [MANY, FEW] = [[5, 10, 20, 40], [1, 2, 4, 8]]
export const frequencyOf = ({ supports, ...one }: HexagonFigures & { supports?: number }): number => supports ?? supportedBy(densityOf(one, ({ homes }) => homes), densityOf(one, ({ jobs }) => jobs))
/** What a place can support. */
const FREQUENCIES = [...SUPPORTED.map(({ every }) => `Every ${every} min`), 'Less often']
const WITH_TEN = ['Every 10 min or better', ...FREQUENCIES]
export const frequencies = (tenMinute?: boolean) => tenMinute ? WITH_TEN : FREQUENCIES
/** Of a whole map, where the same words as those of the service would be taken for it. */
const supporting = (labels: readonly string[]) => labels.map((label) => `Supports ${label[0]!.toLowerCase()}${label.slice(1)}`)
export const minutesSupported = (index: number, tenMinute?: boolean) => tenMinute && index === 0 ? 10 : SUPPORTED[index - (tenMinute ? 1 : 0)]?.every ?? null
export const SHADES: readonly Shade[] = [
  perAcre('demand', 'Transit demand', ({ riders, jobs }) => demandOf(riders, jobs), MANY),
  { id: 'supported', label: 'Supported frequency', unit: 'Supported frequency', labels: supporting(FREQUENCIES), classOf: frequencyOf },
  perAcre('residents', 'Residents', ({ residents }) => residents, MANY),
  perAcre('jobs', 'Jobs', ({ jobs }) => jobs, MANY),
  perAcre('homes', 'Households', ({ homes }) => homes, MANY),
  perAcre('noVehicle', 'Households without a vehicle', ({ noVehicle }) => noVehicle, FEW),
  perAcre('poverty', 'Residents in poverty', ({ poverty }) => poverty, FEW),
  perAcre('over64', 'Residents 65 and over', ({ over64 }) => over64, FEW),
  perAcre('young', 'Residents 18 to 24', ({ young }) => young, FEW),
]
export function shadeOf(id: string, tenMinute?: boolean): Shade {
  const shade = SHADES.find((one) => one.id === id) ?? SHADES[0]!
  return id === 'supported' && tenMinute ? { ...shade, labels: supporting(WITH_TEN) } : shade
}
