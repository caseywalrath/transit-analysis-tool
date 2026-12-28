// How reliable an estimate of a survey is: its standard error as a share of the estimate, in the three classes that Esri
// uses for the American Community Survey. A margin of error at 90% confidence is 1.645 standard errors.
export type Reliability = 'high' | 'medium' | 'low'
const Z90 = 1.645
/** The most that a standard error can be, as a share of the estimate. */
export const MOST = { high: 0.12, medium: 0.4 }

/** Null where nobody publishes a margin of error, and for an estimate of nothing. */
export function reliabilityOf({ value, margin }: { value: number | null; margin?: number | undefined }): Reliability | null {
  if (!value || margin === undefined) return null
  const share = margin / Z90 / Math.abs(value)
  return share <= MOST.high ? 'high' : share <= MOST.medium ? 'medium' : 'low'
}
