// What a demand map can be colored by. Every one is per acre, with the same classes on every map, so that two maps can be compared.
import { demandOf, SUPPORTED, supportedBy } from '../engines/demand.ts'
import { EDGES } from '../engines/frequency.ts'
import { HEXAGON_ACRES } from '../engines/hexagons.ts'
import type { HexagonFigures } from '../project/types.ts'

export interface Shade {
  id: string
  label: string
  /** Of what the classes are, on the map's legend. */
  unit: string
  labels: string[]
  classOf: (hexagon: HexagonFigures) => number
  /** How many there are. None for the frequency. */
  of?: (hexagon: HexagonFigures) => number
}
const labelsOf = (edges: readonly number[]) => [`Under ${edges[0]}`, ...edges.slice(1).map((edge, i) => `${edges[i]}–${edge}`), `${edges.at(-1)} and over`]
const perAcre = (id: string, label: string, of: (hexagon: HexagonFigures) => number, edges: readonly number[]): Shade => ({
  id, label, of, unit: `${label} per acre`, labels: labelsOf(edges), classOf: (hexagon) => edges.filter((edge) => of(hexagon) / HEXAGON_ACRES >= edge).length,
})
const [MANY, FEW] = [[5, 10, 20, 40], [1, 2, 4, 8]]
export const frequencyOf = ({ homes, jobs, supports }: HexagonFigures & { supports?: number }): number => supports ?? supportedBy(homes / HEXAGON_ACRES, jobs / HEXAGON_ACRES)
/** The classes of engines/frequency.ts. */
export const HOW_OFTEN = [...EDGES.map((edge, i) => `Every ${edge} min${i ? '' : ' or better'}`), 'Less often']
/** What a place can support. */
export const FREQUENCIES = [...SUPPORTED.map(({ every }) => `Every ${every} min`), 'Less often']
export const SHADES: readonly Shade[] = [
  perAcre('demand', 'Demand', ({ riders, jobs }) => demandOf(riders, jobs), MANY),
  { id: 'supported', label: 'Supported frequency', unit: 'Supported frequency', labels: FREQUENCIES, classOf: frequencyOf },
  perAcre('residents', 'Residents', ({ residents }) => residents, MANY),
  perAcre('jobs', 'Jobs', ({ jobs }) => jobs, MANY),
  perAcre('homes', 'Households', ({ homes }) => homes, MANY),
  perAcre('noVehicle', 'Households without a vehicle', ({ noVehicle }) => noVehicle, FEW),
  perAcre('poverty', 'Residents in poverty', ({ poverty }) => poverty, FEW),
  perAcre('over64', 'Residents 65 and over', ({ over64 }) => over64, FEW),
  perAcre('young', 'Residents 18 to 24', ({ young }) => young, FEW),
]
export const shadeOf = (id: string): Shade => SHADES.find((one) => one.id === id) ?? SHADES[0]!
