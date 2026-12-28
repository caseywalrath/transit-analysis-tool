import { reliabilityOf } from '../engines/reliability.ts'
import type { Amount } from '../engines/profile.ts'
import { whole } from '../format.ts'
import { useTooltip } from './controls/Tooltip.tsx'

export const marginText = (margin: number | undefined, write = whole) => (margin && Math.round(margin * 10) ? `± ${write(margin)}` : undefined)
/** A number, with something about it on hover. */
export function Num({ children, margin }: { children: string; margin?: string }) {
  return <span className="num" {...useTooltip(margin)}>{children}</span>
}

type Estimated = Pick<Amount, 'value'> & { margin?: number | undefined }
/** The margin of error of an estimate, and how reliable that makes it. */
export function estimateText(of: Estimated, write = whole): string | undefined {
  const [margin, reliability] = [marginText(of.margin, write), reliabilityOf(of)]
  return margin && (reliability ? `${margin}, ${reliability} reliability` : margin)
}
/** Colors a number by how reliable it is. One that is as reliable as it should be, or without a margin of error, stays as it is. */
export function doubtOf(of: Estimated): { 'data-doubt'?: 'medium' | 'low' } {
  const reliability = reliabilityOf(of)
  return reliability && reliability !== 'high' ? { 'data-doubt': reliability } : {}
}
/** A number from a survey, with its margin of error on hover. */
export const Estimate = ({ of, write, children }: { of: Estimated; write?: (value: number) => string; children: string }) =>
  <span className="num" {...doubtOf(of)} {...useTooltip(estimateText(of, write))}>{children}</span>
