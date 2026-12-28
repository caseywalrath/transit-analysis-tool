// The words of Commute Flows that its panel and its setup share.
import type { FlowLines } from '../../project/types.ts'

/** What Connections compares. */
export const BETWEEN = { cities: 'Cities', polygons: 'Polygons' } as const
/** What the width of a line stands for. */
export const LINES: Record<FlowLines, string> = { all: 'All commutes', without: 'Without a transit trip', with: 'With a transit trip' }
