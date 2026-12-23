import { whole } from '../format.ts'
import { useTooltip } from './controls/Tooltip.tsx'

export const marginText = (margin: number | undefined, write = whole) => (margin && Math.round(margin * 10) ? `± ${write(margin)}` : undefined)
/** A number, with its margin of error on hover. */
export function Num({ children, margin }: { children: string; margin?: string }) {
  return <span className="num" {...useTooltip(margin)}>{children}</span>
}
